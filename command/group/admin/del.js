const {
    getContextInfo,
    replyText,
} = require("../../../modules/messageHelper");
const { requireGroupAdmin } = require("../../../helper/groupPermission");
const isBot = require("../../../helper/isBot");

module.exports = async function deleteMessage(
    bot,
    from,
    msg,
    {
        sender,
        contextInfo: passedContextInfo = null,
        usedPrefix = ".",
        cmd = "del",
    } = {},
) {
    if (!(await requireGroupAdmin(bot, from, msg, sender))) return;

    const contextInfo = passedContextInfo || getContextInfo(msg);
    if (!contextInfo?.stanzaId) {
        return replyText(
            bot,
            from,
            msg,
            `⚠️Balas pesan yang mau dihapus dulu ya! 🗑️\n\nCara pakai: ${usedPrefix}${cmd} (reply pesan target)`,
        );
    }

    try {
        await bot.sendMessage(from, {
            delete: {
                remoteJid: from,
                fromMe: isBot(bot, contextInfo.participant),
                id: contextInfo.stanzaId,
                participant: contextInfo.participant,
            },
        });

        await bot.sendMessage(from, { delete: msg.key }).catch(() => {});
    } catch (error) {
        console.error("[DELETE ERROR]", error);
        return replyText(
            bot,
            from,
            msg,
            "❌Gagal ngehapus pesan. Pastiin bot udah jadi admin grup ya!",
        );
    }
};