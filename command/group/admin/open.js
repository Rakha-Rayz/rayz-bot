const { replyText } = require("../../../modules/messageHelper");
const { requireGroupAdmin } = require("../../../helper/groupPermission");

module.exports = async function open(bot, from, msg, { sender } = {}) {
    if (!(await requireGroupAdmin(bot, from, msg, sender))) return;

    try {
        await bot.groupSettingUpdate(from, "not_announcement");

        return replyText(
            bot,
            from,
            msg,
            "Grup udah dibuka lagi! 🔓 Semua anggota sekarang bebas kirim pesan.",
        );
    } catch (err) {
        console.error("[OPEN ERROR]", err);

        return replyText(
            bot,
            from,
            msg,
            "❌Gagal buka grup. Pastiin bot udah jadi admin grup ya!",
        );
    }
};