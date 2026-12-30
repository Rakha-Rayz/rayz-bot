const path = require("path");
const { replyText } = require("../../modules/messageHelper");
const { cleanupFiles } = require("../../modules/tempFile");
const downloadPinterest = require("../../modules/pinterest/index.js");

module.exports = async function pinterestCommand(
    bot,
    from,
    msg,
    { args = [], usedPrefix = ".", cmd = "pin" } = {},
) {
    if (args.length === 0) {
        return replyText(
            bot,
            from,
            msg,
            `Mau cari gambar apa nih? 🔍\n\nKetik: ${usedPrefix}${cmd} <kata kunci> [jumlah 1-10]\nContoh:\n• ${usedPrefix}${cmd} kucing lucu\n• ${usedPrefix}${cmd} wallpaper gunung 3`,
        );
    }

    let count = 1;
    const keywordParts = [...args];

    const lastArg = keywordParts[keywordParts.length - 1];
    if (keywordParts.length > 1 && /^\d+$/.test(lastArg)) {
        count = parseInt(lastArg, 10);
        keywordParts.pop();
    }

    if (count < 1) count = 1;
    if (count > 10) count = 10;

    const keyword = keywordParts.join(" ").trim();
    if (!keyword) {
        return replyText(
            bot,
            from,
            msg,
            `⚠️Kata kuncinya jangan kosong dong \n\nKetik: ${usedPrefix}${cmd} <kata kunci>`,
        );
    }

    await replyText(
        bot,
        from,
        msg,
        `⏳Bentar ya, lagi nyariin ${count} gambar "${keyword}" di Pinterest... 🔍`,
    );

    let downloadedFiles = [];
    try {
        const result = await downloadPinterest(keyword, count);
        downloadedFiles = Array.isArray(result) ? result : [];

        if (downloadedFiles.length === 0) {
            return replyText(
                bot,
                from,
                msg,
                `❌Gambar untuk "${keyword}" nggak ketemu di Pinterest. Coba kata kunci lain ya! 😅`,
            );
        }

        for (let i = 0; i < downloadedFiles.length; i++) {
            await bot.sendMessage(
                from,
                {
                    image: { url: downloadedFiles[i] },
                    caption:
                        i === 0
                            ? `📌 Pinterest: *${keyword}* (${downloadedFiles.length} gambar)`
                            : "",
                },
                { quoted: msg },
            );
        }
    } catch (err) {
        console.error("[PIN ERROR]", err);
        await replyText(
            bot,
            from,
            msg,
            "❌Lagi ada kendala pas ambil gambar dari Pinterest. Coba lagi sebentar ya!",
        );
    } finally {
        if (downloadedFiles.length > 0) {
            cleanupFiles(path.dirname(downloadedFiles[0]));
        }
    }
};
