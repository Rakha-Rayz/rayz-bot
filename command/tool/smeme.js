const { createCanvas, loadImage } = require("@napi-rs/canvas");
const fs = require("fs");
const path = require("path");
const { writeExif } = require("../../modules/exif");
const { runFfmpeg } = require("../../modules/ffmpeg");
const { createTempPath, cleanupFiles } = require("../../modules/tempFile");
const {
    getTargetMessage,
    downloadMediaBuffer,
    replyText,
} = require("../../modules/messageHelper");
const { registerFont } = require("../../lib/fontLoader");

const MAX = 512;
const FONT = "ImpactMeme";
const fontPath = path.join(__dirname, "../../database/fonts/impact.ttf");
const fontFamily = registerFont(fontPath, FONT, "Impact, Arial, sans-serif");

// Cari ukuran font terbesar yang muat dalam 1 baris
function fit(ctx, text, maxW, maxH, startSize, minSize = 6) {
    const upperBound = Math.min(startSize, Math.floor(maxH));

    for (let size = upperBound; size >= minSize; size--) {
        ctx.font = `${size}px ${fontFamily}`;
        const strokeWidth = Math.max(2, size / 7);
        const textWidth = ctx.measureText(text).width + strokeWidth;

        if (textWidth <= maxW && size * 1.1 <= maxH) {
            return size;
        }
    }

    return minSize;
}

function drawText(ctx, text, width, height, position) {
    if (!text) return;

    // Pastikan selalu 1 baris (hilangkan enter/spasi berlebih)
    const singleLine = text.replace(/\s+/g, " ").trim().toUpperCase();
    if (!singleLine) return;

    const pad = width * 0.04;
    const maxW = width - pad * 2;
    const maxH = height * 0.4;
    const startSize = Math.floor(width * 0.2);

    const size = fit(ctx, singleLine, maxW, maxH, startSize);

    ctx.font = `${size}px ${fontFamily}`;
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(2, size / 7);
    ctx.strokeStyle = "#000000";
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "top";

    const lineHeight = size * 1.1;
    const y = position === "top" ? pad : height - pad - lineHeight;

    // Parameter ke-4 (maxW) menjaga agar teks sangat panjang tetap muat 1 baris
    ctx.strokeText(singleLine, width / 2, y, maxW);
    ctx.fillText(singleLine, width / 2, y, maxW);
}

module.exports = async function smeme(
    bot,
    from,
    msg,
    { args = [], text = "", usedPrefix = ".", cmd = "smeme" } = {},
) {
    let tempInput;
    let tempOutput;

    try {
        const raw = (
            text ||
            (Array.isArray(args) ? args.join(" ") : args) ||
            ""
        ).trim();
        if (!raw) {
            return await replyText(
                bot,
                from,
                msg,
                `⚠️ Teks meme-nya belum diisi.\n\nKetik: ${usedPrefix}${cmd} <teks atas> | <teks bawah>\nKirim bareng gambar atau balas gambar yang mau diedit.\n\nContoh:\n• ${usedPrefix}${cmd} halo | dunia\n• ${usedPrefix}${cmd} | teks bawah aja\n• ${usedPrefix}${cmd} teks atas aja`,
            );
        }

        let topText = raw;
        let bottomText = "";
        if (raw.includes("|")) {
            const idx = raw.indexOf("|");
            topText = raw.slice(0, idx).trim();
            bottomText = raw.slice(idx + 1).trim();
        }

        if (!topText && !bottomText) {
            return await replyText(
                bot,
                from,
                msg,
                `⚠️ Isi minimal satu teks ya (atas atau bawah).\n\nContoh: ${usedPrefix}${cmd} teks atas | teks bawah`,
            );
        }

        const targetMsg = getTargetMessage(msg, { unwrap: true });
        const mime = targetMsg.message?.imageMessage?.mimetype || "";

        if (!/image/i.test(mime)) {
            return await replyText(
                bot,
                from,
                msg,
                `⚠️ Gambarnya belum ada. 🖼️\n\nKirim gambar pakai caption ${usedPrefix}${cmd} <teks> atau balas gambar yang mau dijadiin stiker meme.`,
            );
        }

        const mediaBuffer = await downloadMediaBuffer(bot, targetMsg);
        if (!mediaBuffer?.length) {
            return await replyText(
                bot,
                from,
                msg,
                "❌ Gagal ngunduh gambarnya dari WhatsApp. Coba kirim ulang gambarnya ya!",
            );
        }

        const img = await loadImage(mediaBuffer);
        if (!img.width || !img.height) {
            throw new Error("Dimensi gambar tidak valid.");
        }

        const scale = MAX / Math.max(img.width, img.height);
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = createCanvas(width, height);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        drawText(ctx, topText, width, height, "top");
        drawText(ctx, bottomText, width, height, "bottom");

        const png = canvas.toBuffer("image/png");

        tempInput = createTempPath("smeme", "png");
        tempOutput = createTempPath("smeme", "webp");
        fs.writeFileSync(tempInput, png);

        await runFfmpeg([
            "-y",
            "-i",
            tempInput,
            "-vf",
            "scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
            "-f",
            "webp",
            tempOutput,
        ]);

        const finalSticker = await writeExif(
            fs.readFileSync(tempOutput),
            "Smeme",
            "Rayz: by Rakha",
        );

        await bot.sendMessage(from, { sticker: finalSticker }, { quoted: msg });
    } catch (err) {
        console.error("[SMEME ERROR]", err);
        await replyText(
            bot,
            from,
            msg,
            "❌ Waduh, gagal bikin stiker meme. Pastiin gambarnya aman dan nggak rusak, lalu coba lagi ya!",
        );
    } finally {
        cleanupFiles(tempInput, tempOutput);
    }
};