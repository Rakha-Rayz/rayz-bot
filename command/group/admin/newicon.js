const {
    getTargetMessage,
    downloadMediaBuffer,
    replyText,
} = require("../../../modules/messageHelper");
const { requireGroupAdmin } = require("../../../helper/groupPermission");

module.exports = async function newicon(
    bot,
    from,
    msg,
    { sender, usedPrefix = ".", cmd = "newicon" } = {},
) {
    if (!(await requireGroupAdmin(bot, from, msg, sender))) return;

    try {
        const targetMsg = getTargetMessage(msg, { unwrap: true });

        if (!targetMsg.message?.imageMessage) {
            return replyText(
                bot,
                from,
                msg,
                `⚠️Gambarnya belum ada! 🖼️\n\nKirim gambar pakai caption ${usedPrefix}${cmd} atau balas gambar yang mau dijadiin foto profil grup.`,
            );
        }

        const image = await downloadMediaBuffer(bot, targetMsg);
        if (!image?.length) {
            throw new Error("❌Gagal mengunduh gambar dari WhatsApp.");
        }

        await bot.updateProfilePicture(from, image);

        return replyText(
            bot,
            from,
            msg,
            "✅Foto profil grup udah berhasil diganti. ✨",
        );
    } catch (error) {
        console.error("[NEWICON ERROR]", error);

        return replyText(
            bot,
            from,
            msg,
            "❌Gagal ganti foto profil grup. Pastiin bot udah jadi admin dan gambarnya valid! ⚠️",
        );
    }
};