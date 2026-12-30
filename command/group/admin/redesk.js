const { replyText } = require("../../../modules/messageHelper");
const { requireGroupAdmin } = require("../../../helper/groupPermission");

module.exports = async function redesk(
    bot,
    from,
    msg,
    { sender, args = [], text = "", usedPrefix = ".", cmd = "redesk" } = {},
) {
    if (!(await requireGroupAdmin(bot, from, msg, sender))) return;

    const description = (
        text ||
        (Array.isArray(args) ? args.join(" ") : args) ||
        ""
    ).trim();

    if (!description) {
        return replyText(
            bot,
            from,
            msg,
            `Deskripsi barunya belum ditulis! ✏️\n\nKetik: ${usedPrefix}${cmd} <deskripsi baru>\nContoh: ${usedPrefix}${cmd} Selamat datang di grup!`,
        );
    }

    try {
        await bot.groupUpdateDescription(from, description);

        return replyText(
            bot,
            from,
            msg,
            "✅Deskripsi grup udah berhasil diperbarui! 📝",
        );
    } catch (error) {
        console.error("[REDESK ERROR]", error);

        return replyText(
            bot,
            from,
            msg,
            "❌Gagal ngubah deskripsi grup. Pastiin bot udah jadi admin grup ya! ⚠️",
        );
    }
};