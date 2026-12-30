const fs = require("fs");
const { writeExif } = require("../../modules/exif");
const { runFfmpeg } = require("../../modules/ffmpeg");
const { createTempPath, cleanupFiles } = require("../../modules/tempFile");
const {
    getTargetMessage,
    downloadMediaBuffer,
    replyText,
} = require("../../modules/messageHelper");

module.exports = async function sticker(
    bot,
    from,
    msg,
    { args = [], text = "", usedPrefix = ".", cmd = "s" } = {},
) {
    let tempInput;
    let tempOutput;

    try {
        const targetMsg = getTargetMessage(msg, { unwrap: true });

        const mime =
            targetMsg.message?.imageMessage?.mimetype ||
            targetMsg.message?.videoMessage?.mimetype ||
            "";

        if (!/^(image|video)\//i.test(mime)) {
            return await replyText(
                bot,
                from,
                msg,
                `⚠️Gambar atau videonya mana 🖼️\n\nKirim media pakai caption ${usedPrefix}${cmd} atau balas media yang mau dijadiin stiker (video maks 25 detik ya).`,
            );
        }

        const isVideo = /^video\//i.test(mime);
        const seconds = targetMsg.message?.videoMessage?.seconds;

        if (isVideo && seconds && seconds > 25) {
            return await replyText(
                bot,
                from,
                msg,
                `⚠️Videonya kepanjangan tuh (${seconds} detik) 😅 Maksimal 25 detik aja biar bisa jadi stiker.`,
            );
        }

        const mediaBuffer = await downloadMediaBuffer(bot, targetMsg);
        if (!mediaBuffer?.length) {
            return await replyText(
                bot,
                from,
                msg,
                "❌Gagal ngunduh medianya dari WhatsApp. Coba kirim ulang lagi ya!",
            );
        }

        tempInput = createTempPath("rayz", isVideo ? "mp4" : "jpg");
        tempOutput = createTempPath("rayz", "webp");

        fs.writeFileSync(tempInput, mediaBuffer);

        const ffmpegArgs = isVideo
            ? [
                  "-y",
                  "-i",
                  tempInput,
                  "-t",
                  "10",
                  "-vf",
                  "fps=15,scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba",
                  "-an",
                  "-c:v",
                  "libwebp_anim",
                  "-quality",
                  "75",
                  "-compression_level",
                  "6",
                  "-loop",
                  "0",
                  "-f",
                  "webp",
                  tempOutput,
              ]
            : [
                  "-y",
                  "-i",
                  tempInput,
                  "-vf",
                  "scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba",
                  "-frames:v",
                  "1",
                  "-c:v",
                  "libwebp",
                  "-quality",
                  "85",
                  "-compression_level",
                  "6",
                  "-f",
                  "webp",
                  tempOutput,
              ];

        await runFfmpeg(ffmpegArgs);

        if (!fs.existsSync(tempOutput) || fs.statSync(tempOutput).size === 0) {
            throw new Error("FFmpeg tidak menghasilkan file WebP.");
        }

        const stickerName =
            (text || (Array.isArray(args) ? args.join(" ") : args) || "").trim() ||
            "Sticker";
        const rawWebp = fs.readFileSync(tempOutput);
        const finalSticker = await writeExif(
            rawWebp,
            stickerName,
            "Rayz: by Rakha",
        );

        await bot.sendMessage(
            from,
            { sticker: finalSticker },
            { quoted: msg },
        );
    } catch (err) {
        console.error("[STICKER ERROR]", err);
        await replyText(
            bot,
            from,
            msg,
            "❌Yah, gagal bikin stikernya. Pastiin format gambar atau videonya bener lalu coba lagi ya!",
        );
    } finally {
        cleanupFiles(tempInput, tempOutput);
    }
};