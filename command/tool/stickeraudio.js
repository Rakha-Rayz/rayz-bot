const {
    prepareWAMessageMedia,
    proto,
    WAProto,
} = require("@rexxhayanasi/elaina-baileys");
const crypto = require("crypto");
const fs = require("fs");
const webp = require("node-webpmux");
const { writeExif } = require("../../modules/exif");
const { runFfmpeg, probeVideo } = require("../../modules/ffmpeg");
const { createTempPath, cleanupFiles } = require("../../modules/tempFile");
const {
    getTargetMessage,
    downloadMediaBuffer,
    replyText,
} = require("../../modules/messageHelper");

const Proto = proto || WAProto;

const MAX_DURATION_SEC = 25;
const TARGET_FPS = 30;
// Batas aman WhatsApp untuk animated sticker agar langsung auto-play
const MAX_STICKER_BYTES = 950 * 1024;
const MAX_AUDIO_BYTES = 950 * 1024;

// Menyimpan payload audio sementara berdasarkan SHA-256 WebP agar aman jika ada request bersamaan
const pendingAudioStickers = new Map();
const HOOK_SYMBOL = Symbol.for("rayz.audioStickerProtoHookInstalled");

/**
 * Pasang hook sekali pada Proto.Message.encode agar stickerMessage yang terdaftar
 * otomatis dibungkus menjadi audioStickerMessage (field 134 -> 1 -> 26 + field 24, 25, 26).
 */
function ensureAudioStickerProtoHook() {
    if (
        !Proto?.Message?.encode ||
        !Proto?.Message?.StickerMessage?.encode ||
        !Proto?.Message?.AudioMessage?.encode
    ) {
        throw new Error(
            "Proto.Message / StickerMessage / AudioMessage tidak ditemukan di @rexxhayanasi/elaina-baileys.",
        );
    }

    if (Proto.Message[HOOK_SYMBOL]) return;

    const originalEncode = Proto.Message.encode;

    Proto.Message.encode = function encodeWithAudioSticker(message, writer) {
        if (message && message.stickerMessage && !message.audioStickerMessage) {
            const sha = message.stickerMessage.fileSha256;
            const key = sha ? Buffer.from(sha).toString("base64") : null;
            const pending = key ? pendingAudioStickers.get(key) : null;

            if (pending) {
                const msgWithoutSticker = { ...message };
                delete msgWithoutSticker.stickerMessage;

                const w = originalEncode.call(this, msgWithoutSticker, writer);

                const stickerCopy = {
                    ...message.stickerMessage,
                    width: pending.width,
                    height: pending.height,
                    isAnimated: true,
                };
                delete stickerCopy.premium;
                delete stickerCopy.emojis;
                delete stickerCopy.audioMessage;

                // Field 134: audioStickerMessage (FutureProofMessage)
                w.uint32((134 << 3) | 2);
                w.fork();
                // Field 1: FutureProofMessage.message (Message)
                w.uint32((1 << 3) | 2);
                w.fork();
                // Field 26: Message.stickerMessage (StickerMessage)
                w.uint32((26 << 3) | 2);
                w.fork();

                Proto.Message.StickerMessage.encode(stickerCopy, w);
                // Field 24: premium = 0
                w.uint32((24 << 3) | 0).uint32(0);
                // Field 25: emojis
                w.uint32((25 << 3) | 2).string(pending.emoji || "🔊");
                // Field 26: audioMessage
                w.uint32((26 << 3) | 2);
                w.fork();
                Proto.Message.AudioMessage.encode(pending.audioMessage, w);

                w.ldelim(); // tutup audioMessage
                w.ldelim(); // tutup stickerMessage
                w.ldelim(); // tutup FutureProofMessage.message
                w.ldelim(); // tutup Message.audioStickerMessage

                return w;
            }
        }

        return originalEncode.call(this, message, writer);
    };

    Proto.Message[HOOK_SYMBOL] = true;
}

function formatKB(bytes) {
    return `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * Memakai writeExif dari module/exif.js lalu menyisipkan field "sound-sha256"
 * ke dalam payload JSON EXIF serta membaca dimensi asli WebP (tanpa gepeng/pad).
 */
async function buildStickerWithExifAndSoundHash(
    rawWebpBuffer,
    oggBuffer,
    stickerName,
) {
    const webpFromModule = await writeExif(
        rawWebpBuffer,
        stickerName,
        "Rayz: by Rakha",
    );

    const img = new webp.Image();
    await img.load(webpFromModule);

    const width = img.width || 512;
    const height = img.height || 512;

    if (img.exif && img.exif.length > 22) {
        const header = img.exif.subarray(0, 22);
        const declaredLen = img.exif.readUInt32LE(14);
        const jsonSlice =
            declaredLen > 0 && 22 + declaredLen <= img.exif.length
                ? img.exif.subarray(22, 22 + declaredLen)
                : img.exif.subarray(22);

        const jsonStr = jsonSlice.toString("utf-8").replace(/\0+$/, "");
        const parsed = JSON.parse(jsonStr);
        parsed["sound-sha256"] = crypto
            .createHash("sha256")
            .update(oggBuffer)
            .digest("base64");

        const updatedJsonBuff = Buffer.from(JSON.stringify(parsed), "utf-8");
        const updatedExif = Buffer.concat([Buffer.from(header), updatedJsonBuff]);
        updatedExif.writeUIntLE(updatedJsonBuff.length, 14, 4);

        img.exif = updatedExif;
    }

    const finalBuffer = await img.save(null);
    return { finalBuffer, width, height };
}

module.exports = async function stickeraudio(bot, from, msg, { usedPrefix = ".", cmd = "sa" } = {}) {
    let tempInput;
    let tempWebp;
    let tempOgg;
    let stickerSha256B64;

    const jobId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const startTime = Date.now();
    let currentStage = "Inisialisasi";

    const logDebug = (stage, detail) => {
        currentStage = stage;
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
        console.log(
            `[StickerAudio][${jobId}][+${elapsed}s] [${stage}] ${detail}`,
        );
    };

    try {
        ensureAudioStickerProtoHook();

        const targetMsg = getTargetMessage(msg, { unwrap: true });
        const videoMsg = targetMsg.message?.videoMessage;
        const mime = videoMsg?.mimetype || "";

        if (!/^video\//i.test(mime)) {
            return await replyText(
                bot,
                from,
                msg,
                `⚠️Videonya tidak ada 🎬\n\nKirim video pakai caption ${usedPrefix}${cmd} atau balas video yang mau dijadiin stiker bersuara (maks ${MAX_DURATION_SEC} detik).`,
            );
        }

        const reportedSeconds = Number(videoMsg?.seconds || 0);
        if (reportedSeconds > MAX_DURATION_SEC) {
            return await replyText(
                bot,
                from,
                msg,
                `⚠️Videonya kepanjangan (${reportedSeconds} detik) 😅 Maksimal durasi yang didukung cuma ${MAX_DURATION_SEC} detik ya.`,
            );
        }

        // [1/6] Download Media
        logDebug("1/6 DOWNLOAD", "Mengunduh video dari WhatsApp...");

        const mediaBuffer = await downloadMediaBuffer(bot, targetMsg);
        if (!mediaBuffer?.length) {
            throw new Error("Gagal mengunduh media video dari WhatsApp.");
        }

        tempInput = createTempPath("rayz_sa", "mp4");
        tempWebp = createTempPath("rayz_sa", "webp");
        tempOgg = createTempPath("rayz_sa", "ogg");

        fs.writeFileSync(tempInput, mediaBuffer);
        logDebug(
            "1/6 DOWNLOAD",
            `Video diunduh (${formatKB(mediaBuffer.length)})`,
        );

        // [2/6] Probe Video & Audio
        logDebug("2/6 PROBE", "Mengecek resolusi, durasi, & track audio...");
        const probe = await probeVideo(tempInput);

        if (!probe.hasAudio) {
            logDebug(
                "2/6 PROBE",
                "Ditolak: video tidak memiliki track audio.",
            );
            return await replyText(
                bot,
                from,
                msg,
                "⚠️Video ini nggak ada suaranya! 🔇 Pastiin videonya ada audio biar bisa jadi stiker bersuara.",
            );
        }

        const actualDuration = probe.duration || reportedSeconds;
        if (actualDuration > MAX_DURATION_SEC + 0.5) {
            logDebug(
                "2/6 PROBE",
                `Ditolak: durasi ${actualDuration.toFixed(1)}s > ${MAX_DURATION_SEC}s`,
            );
            return await replyText(
                bot,
                from,
                msg,
                `Durasi videonya kepanjangan nih (${actualDuration.toFixed(1)} detik). Maksimal ${MAX_DURATION_SEC} detik ya! ⏱️`,
            );
        }

        const targetDurationNum =
            actualDuration > 0
                ? Math.min(actualDuration, MAX_DURATION_SEC)
                : MAX_DURATION_SEC;
        const targetDurationArg = targetDurationNum.toFixed(3);
        const dimInfo =
            probe.width && probe.height
                ? `${probe.width}x${probe.height}`
                : "auto";
        logDebug(
            "2/6 PROBE",
            `OK (${dimInfo}, durasi ${targetDurationNum.toFixed(2)}s, audio: ada)`,
        );

        // [3/6] Encode Audio Ogg/Opus
        logDebug("3/6 AUDIO", "Mengonversi audio ke Ogg/Opus (48kHz)...");

        const encodeAudio = async (bitrate) => {
            await runFfmpeg(
                [
                    "-y",
                    "-i",
                    tempInput,
                    "-t",
                    targetDurationArg,
                    "-vn",
                    "-map",
                    "0:a:0",
                    "-ac",
                    "1",
                    "-ar",
                    "48000",
                    "-c:a",
                    "libopus",
                    "-b:a",
                    bitrate,
                    "-vbr",
                    "on",
                    "-application",
                    "audio",
                    "-f",
                    "ogg",
                    tempOgg,
                ],
                24000,
            );
            return fs.readFileSync(tempOgg);
        };

        let oggBuffer = await encodeAudio("96k");
        if (oggBuffer.length > MAX_AUDIO_BYTES) {
            logDebug(
                "3/6 AUDIO",
                `Audio ${formatKB(oggBuffer.length)} > batas, turunkan bitrate ke 48k`,
            );
            oggBuffer = await encodeAudio("48k");
        }
        if (!oggBuffer?.length) {
            throw new Error("FFmpeg tidak menghasilkan file audio Ogg/Opus.");
        }
        logDebug("3/6 AUDIO", `Audio selesai (${formatKB(oggBuffer.length)})`);

        // [4/6] Encode Animated WebP (30 FPS, No Gepeng, No Spot Kosong)
        logDebug("4/6 WEBP", `Merender sticker animasi ${TARGET_FPS} FPS...`);

        const encodeProfiles = [
            {
                maxSide: 512,
                fps: TARGET_FPS,
                quality: 85,
                label: "Original HD (512px, 30fps, q85)",
            },
            {
                maxSide: 512,
                fps: TARGET_FPS,
                quality: 72,
                label: "High (512px, 30fps, q72)",
            },
            {
                maxSide: 512,
                fps: TARGET_FPS,
                quality: 58,
                label: "Medium-High (512px, 30fps, q58)",
            },
            {
                maxSide: 512,
                fps: TARGET_FPS,
                quality: 44,
                label: "Medium (512px, 30fps, q44)",
            },
            {
                maxSide: 384,
                fps: TARGET_FPS,
                quality: 58,
                label: "Scaled 384px (30fps, q58)",
            },
            {
                maxSide: 384,
                fps: TARGET_FPS,
                quality: 42,
                label: "Scaled 384px (30fps, q42)",
            },
            {
                maxSide: 320,
                fps: TARGET_FPS,
                quality: 44,
                label: "Scaled 320px (30fps, q44)",
            },
            {
                maxSide: 320,
                fps: 24,
                quality: 40,
                label: "Fallback 320px (24fps, q40)",
            },
            {
                maxSide: 256,
                fps: 20,
                quality: 35,
                label: "Compact Fallback 256px (20fps, q35)",
            },
        ];

        let rawWebpBuffer = null;
        let usedProfile = encodeProfiles[0];

        for (let i = 0; i < encodeProfiles.length; i++) {
            const profile = encodeProfiles[i];

            // Normalisasi SAR dulu agar video anamorphic tidak gepeng,
            // lalu scale proporsional tanpa pad (tidak ada spot kosong).
            const vf = [
                `fps=${profile.fps}`,
                "scale='trunc(iw*sar/2)*2':ih:flags=lanczos",
                "setsar=1",
                `scale='if(gte(iw,ih),${profile.maxSide},-2)':'if(gte(iw,ih),-2,${profile.maxSide})':flags=lanczos`,
                "format=rgba",
            ].join(",");

            logDebug(
                "4/6 WEBP",
                `Percobaan ${i + 1}/${encodeProfiles.length}: ${profile.label}`,
            );

            await runFfmpeg(
                [
                    "-y",
                    "-i",
                    tempInput,
                    "-t",
                    targetDurationArg,
                    "-vf",
                    vf,
                    "-an",
                    "-c:v",
                    "libwebp_anim",
                    "-quality",
                    String(profile.quality),
                    "-compression_level",
                    "6",
                    "-preset",
                    "picture",
                    "-loop",
                    "0",
                    "-f",
                    "webp",
                    tempWebp,
                ],
                24000,
            );

            if (!fs.existsSync(tempWebp) || fs.statSync(tempWebp).size === 0) {
                throw new Error("FFmpeg tidak menghasilkan file WebP.");
            }

            const candidate = fs.readFileSync(tempWebp);
            logDebug(
                "4/6 WEBP",
                `Hasil ${profile.label} => ${formatKB(candidate.length)}`,
            );

            rawWebpBuffer = candidate;
            usedProfile = profile;

            if (candidate.length <= MAX_STICKER_BYTES) {
                break;
            }
        }

        if (!rawWebpBuffer || rawWebpBuffer.length > MAX_STICKER_BYTES) {
            throw new Error(
                `Ukuran stiker (${formatKB(rawWebpBuffer?.length || 0)}) masih melebihi batas 950 KB WhatsApp. Coba potong durasi video sedikit lebih pendek.`,
            );
        }

        // [5/6] Pasang EXIF (exif.js) + sound-sha256 & Upload Audio
        logDebug(
            "5/6 EXIF_UPLOAD",
            "Memasang EXIF (exif.js) & mengunggah track audio ke server WA...",
        );

        const stickerName = "Sticker Audio";
        const {
            finalBuffer: finalSticker,
            width,
            height,
        } = await buildStickerWithExifAndSoundHash(
            rawWebpBuffer,
            oggBuffer,
            stickerName,
        );

        const audioMedia = await prepareWAMessageMedia(
            {
                audio: oggBuffer,
                mimetype: "audio/ogg; codecs=opus",
                ptt: false,
                seconds: Math.max(1, Math.round(targetDurationNum)),
            },
            { upload: bot.waUploadToServer },
        );

        if (!audioMedia?.audioMessage) {
            throw new Error("Gagal mengunggah track audio ke server WhatsApp.");
        }
        logDebug("5/6 EXIF_UPLOAD", `Selesai (${width}x${height}px)`);

        // [6/6] Kirim Sticker Audio
        logDebug("6/6 SEND", "Mengirim sticker audio ke chat...");

        stickerSha256B64 = crypto
            .createHash("sha256")
            .update(finalSticker)
            .digest("base64");

        pendingAudioStickers.set(stickerSha256B64, {
            audioMessage: audioMedia.audioMessage,
            width,
            height,
            emoji: "🔊",
        });

        await bot.sendMessage(
            from,
            { sticker: finalSticker },
            { quoted: msg },
        );

        const totalTime = ((Date.now() - startTime) / 1000).toFixed(2);
        logDebug(
            "DONE",
            `Terkirim dalam ${totalTime}s | ${width}x${height}px | ${usedProfile.label} | WebP ${formatKB(finalSticker.length)} | Audio ${formatKB(oggBuffer.length)}`,
        );
    } catch (err) {
        console.error(
            `[StickerAudio][${jobId}] Error pada tahap [${currentStage}]:`,
            err,
        );

        await replyText(
            bot,
            from,
            msg,
            `❌Gagal bikin stiker bersuara. Pastiin videonya ada audio, durasi di bawah ${MAX_DURATION_SEC} detik, dan ukurannya nggak terlalu gede ya! ⚠️`,
        );
    } finally {
        if (stickerSha256B64) {
            pendingAudioStickers.delete(stickerSha256B64);
        }
        cleanupFiles(tempInput, tempWebp, tempOgg);
    }
};