const { getQuotedMessage, replyText } = require("../../modules/messageHelper");
const { downloadTikTok } = require("../../modules/tiktok/index.js");

module.exports = async function tiktok(bot, from, msg, ctx) {
    try {
        const quoted = await getQuotedMessage(msg, {
            unwrap: true
        });

        const input = ctx.text || quoted || "";

        const match = String(input).match(
            /https?:\/\/(?:www\.|vm\.|vt\.)?tiktok\.com\/[^\s]+/i
        );

        if (!match) {
            return await replyText(
                bot,
                from,
                msg,
                "⚠️ Masukkan link video TikTok atau reply pesan yang berisi link TikTok."
            );
        }

        const url = match[0].replace(/[),.!?]+$/, "");

        await replyText(
            bot,
            from,
            msg,
            "⏳ Sedang mengunduh video TikTok..."
        );

        const result = await downloadTikTok(url);

        await bot.sendMessage(
            from,
            {
                video: result.buffer,
                mimetype: "video/mp4",
                caption: `🎬 ${result.caption}\n\n👤 ${result.author}`
            },
            {
                quoted: msg
            }
        );
    } catch (error) {
        console.error("[TIKTOK]", error);

        return await replyText(
            bot,
            from,
            msg,
            `❌ Gagal mengunduh video TikTok.\n\n${error.message}`
        );
    }
};