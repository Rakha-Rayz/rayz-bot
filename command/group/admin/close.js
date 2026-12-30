const { replyText } = require("../../../modules/messageHelper");
const { requireGroupAdmin } = require("../../../helper/groupPermission");

module.exports = async function close(bot, from, msg, { sender } = {}) {
    if (!(await requireGroupAdmin(bot, from, msg, sender))) return;

    try {
        await bot.groupSettingUpdate(from, "announcement");

        return replyText(
            bot,
            from,
            msg,
            "Grup berhasil ditutup🔒.",
        );
    } catch (err) {
        console.error("[CLOSE ERROR]", err);

        return replyText(
            bot,
            from,
            msg,
            "❌Gagal tutup grup! Pastiin bot udah jadi admin grup ya!",
        );
    }
};