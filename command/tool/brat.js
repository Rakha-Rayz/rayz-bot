const { createCanvas, loadImage } = require("@napi-rs/canvas");
const fs = require("fs");
const path = require("path");
const { writeExif } = require("../../modules/exif");
const { runFfmpeg } = require("../../modules/ffmpeg");
const { createTempPath, cleanupFiles } = require("../../modules/tempFile");
const { getQuotedMessage, replyText } = require("../../modules/messageHelper");
const getText = require("../../modules/getText");
const { registerFont } = require("../../lib/fontLoader");

const SIZE = 512;
const PAD = 22;
const BLUR_SIGMA = 2;
const FONT = "BratFont";
const MAX_EMOJI_CACHE = 500;

const fontPath = path.join(__dirname, "../../database/fonts/arialnarrow.ttf");
const fontFamily = registerFont(fontPath, FONT, "sans-serif");

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const isEmoji = (g) =>
    /\p{Extended_Pictographic}/u.test(g) ||
    /^[\u{1F1E6}-\u{1F1FF}]{2}$/u.test(g);

const emojiCache = new Map();

function setEmojiCache(key, value) {
    if (emojiCache.size >= MAX_EMOJI_CACHE) {
        const oldestKey = emojiCache.keys().next().value;
        emojiCache.delete(oldestKey);
    }
    emojiCache.set(key, value);
}

async function getEmojiImage(g) {
    if (emojiCache.has(g)) return emojiCache.get(g);

    const full = [...g].map((c) => c.codePointAt(0).toString(16));
    const stripped = full.filter((c) => c !== "fe0f");

    const names = [full.join("-")];
    if (stripped.join("-") !== names[0]) names.push(stripped.join("-"));

    const base =
        "https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/";

    let img = null;
    for (const name of names) {
        try {
            const fetchOptions =
                typeof AbortSignal?.timeout === "function"
                    ? { signal: AbortSignal.timeout(5000) }
                    : {};
            const res = await fetch(`${base}${name}.png`, fetchOptions);
            if (res.ok) {
                img = await loadImage(Buffer.from(await res.arrayBuffer()));
                break;
            }
        } catch {
            // Abaikan error fetch dan coba kandidat berikutnya
        }
    }

    setEmojiCache(g, img);
    return img;
}

function toSegments(word) {
    const segs = [];
    for (const { segment: g } of segmenter.segment(word)) {
        if (isEmoji(g)) {
            segs.push({ t: "emoji", v: g });
        } else if (segs.length && segs[segs.length - 1].t === "text") {
            segs[segs.length - 1].v += g;
        } else {
            segs.push({ t: "text", v: g });
        }
    }
    return segs;
}

function measureSegments(ctx, segs, emojiW) {
    return segs.reduce(
        (acc, s) => acc + (s.t === "emoji" ? emojiW : ctx.measureText(s.v).width),
        0,
    );
}

function layout(ctx, tokens, size, maxW, { allowSplitLong = false } = {}) {
    ctx.font = `${size}px ${fontFamily}`;
    const emojiW = size * 1.0;
    const spaceW = ctx.measureText(" ").width;

    const measured = [];
    for (const segs of tokens) {
        const w = measureSegments(ctx, segs, emojiW);
        if (w <= maxW) {
            measured.push({ segs, w });
            continue;
        }
        if (!allowSplitLong) return null;

        // Pecah kata yang melebihi lebar kanvas agar tidak menghasilkan stiker kosong
        const flat = [];
        for (const s of segs) {
            if (s.t === "emoji") {
                flat.push(s);
            } else {
                for (const { segment: g } of segmenter.segment(s.v)) {
                    flat.push({ t: "text", v: g });
                }
            }
        }
        let chunk = [];
        let chunkW = 0;
        for (const unit of flat) {
            const uw = unit.t === "emoji" ? emojiW : ctx.measureText(unit.v).width;
            if (chunk.length && chunkW + uw > maxW) {
                measured.push({ segs: chunk, w: chunkW });
                chunk = [unit];
                chunkW = uw;
            } else {
                chunk.push(unit);
                chunkW += uw;
            }
        }
        if (chunk.length) measured.push({ segs: chunk, w: chunkW });
    }

    const lines = [];
    let cur = [];
    let curW = 0;

    for (const m of measured) {
        const need = cur.length ? curW + spaceW + m.w : m.w;
        if (need > maxW && cur.length) {
            lines.push(cur);
            cur = [m];
            curW = m.w;
        } else {
            cur.push(m);
            curW = need;
        }
    }

    if (cur.length) lines.push(cur);
    return { lines, emojiW, spaceW };
}

async function renderPng(text) {
    const canvas = createCanvas(SIZE, SIZE);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, SIZE, SIZE);

    const words = text.split(/\s+/).filter(Boolean);
    const tokens = words.map(toSegments);

    // Preload emoji unik secara paralel
    const uniqueEmojis = new Set();
    for (const segs of tokens) {
        for (const s of segs) {
            if (s.t === "emoji") uniqueEmojis.add(s.v);
        }
    }
    if (uniqueEmojis.size > 0) {
        await Promise.all([...uniqueEmojis].map((e) => getEmojiImage(e)));
    }

    const maxW = SIZE - PAD * 2;
    const maxH = SIZE - PAD * 2;
    const lineHeight = 1.0;

    let result = null;
    let size = 220;
    for (; size >= 10; size -= 2) {
        const r = layout(ctx, tokens, size, maxW);
        if (r && r.lines.length * size * lineHeight <= maxH) {
            result = r;
            break;
        }
    }

    if (!result) {
        size = 10;
        result = layout(ctx, tokens, size, maxW, { allowSplitLong: true }) || {
            lines: [],
            emojiW: size,
            spaceW: size / 3,
        };
    }

    ctx.font = `${size}px ${fontFamily}`;
    ctx.fillStyle = "#000000";
    ctx.textBaseline = "alphabetic";

    const { lines, emojiW, spaceW } = result;
    lines.forEach((line, i) => {
        const top = PAD + i * size * lineHeight;
        const base = top + size * 0.85;
        const totalW = line.reduce((acc, m) => acc + m.w, 0);
        const gap =
            line.length > 1 ? (maxW - totalW) / (line.length - 1) : spaceW;

        let x = PAD;
        for (const m of line) {
            for (const s of m.segs) {
                if (s.t === "emoji") {
                    const img = emojiCache.get(s.v);
                    if (img) {
                        ctx.drawImage(
                            img,
                            x,
                            top + size * 0.05,
                            emojiW * 0.95,
                            size * 0.95,
                        );
                    }
                    x += emojiW;
                } else {
                    ctx.fillText(s.v, x, base);
                    x += ctx.measureText(s.v).width;
                }
            }
            x += gap;
        }
    });

    return canvas.toBuffer("image/png");
}

module.exports = async function brat(
    bot,
    from,
    msg,
    { args = [], text: rawText = "", usedPrefix = ".", cmd = "brat" } = {},
) {
    let tempInput;
    let tempOutput;

    try {
        let text = (
            rawText ||
            (Array.isArray(args) ? args.join(" ") : args) ||
            ""
        ).trim();

        if (!text) {
            const quoted = getQuotedMessage(msg, { unwrap: true });
            text = quoted ? getText({ message: quoted }).trim() : "";
        }

        if (!text) {
            return await replyText(
                bot,
                from,
                msg,
                `Teksnya mana?\n\nKetik: ${usedPrefix}${cmd} <teks> (atau balas pesan teks orang)\nContoh: ${usedPrefix}${cmd} Vanilla`,
            );
        }

        const png = await renderPng(text);

        tempInput = createTempPath("brat", "png");
        tempOutput = createTempPath("brat", "webp");
        fs.writeFileSync(tempInput, png);

        await runFfmpeg([
            "-y",
            "-i",
            tempInput,
            "-vf",
            `gblur=sigma=${BLUR_SIGMA},scale=512:512`,
            "-f",
            "webp",
            tempOutput,
        ]);

        const finalSticker = await writeExif(
            fs.readFileSync(tempOutput),
            "Text Anomali😹",
            "Rayz: By Rakha",
        );

        await bot.sendMessage(from, { sticker: finalSticker }, { quoted: msg });
    } catch (err) {
        console.error("[BRAT ERROR]", err);
        await replyText(
            bot,
            from,
            msg,
            "❌Yah, gagal bikin stiker brat. Coba ulangi lagi sebentar ya!",
        );
    } finally {
        cleanupFiles(tempInput, tempOutput);
    }
};