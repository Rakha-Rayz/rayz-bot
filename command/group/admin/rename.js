const { replyText } = require("../../../modules/messageHelper");
const { requireGroupAdmin } = require("../../../helper/groupPermission");

module.exports = async function rename(
    bot,
    from,
    msg,
    { sender, args = [], text = "", usedPrefix = ".", cmd = "rename" } = {},
) {
    if (!(await requireGroupAdmin(bot, from, msg, sender))) return;

    const subject = (
        text ||
        (Array.isArray(args) ? args.join(" ") : args) ||
        ""
    ).trim();

    if (!subject) {
        return replyText(
            bot,
            from,
            msg,
            `⚠️Nama grup barunya belum diisi! ✏️\n\nKetik: ${usedPrefix}${cmd} <nama baru>\nContoh: ${usedPrefix}${cmd} Grup Rayz`,
        );
    }

    try {
        await bot.groupUpdateSubject(from, subject);

        return replyText(
            bot,
            from,
            msg,
            `✅Nama grup sekarang udah diganti jadi *${subject}*. ✨`,
        );
    } catch (error) {
        console.error("[RENAME ERROR]", error);

        return replyText(
            bot,
            from,
            msg,
            "❌Gagal ngubah nama grup. Pastiin bot udah jadi admin grup ya!",
        );
    }
};