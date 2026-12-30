const { getPublic, setPublic, isOwnerOrBot } = require("../../modules/access");
const { replyText } = require("../../modules/messageHelper");

module.exports = async function selfmode(
    bot,
    from,
    msg,
    { args = [], usedPrefix = ".", cmd = "selfmode" } = {},
) {
    if (!isOwnerOrBot(msg)) return;

    const arg = (
        Array.isArray(args) ? args[0] : String(args || "").trim().split(/\s+/)[0]
    )?.toLowerCase();

    if (arg === "on") {
        setPublic(false);
        return replyText(
            bot,
            from,
            msg,
            "Mode pribadi aktif! 🔒 Sekarang cuma owner sama nomor bot yang bisa akses Rayz.",
        );
    }

    if (arg === "off") {
        setPublic(true);
        return replyText(
            bot,
            from,
            msg,
            "Mode publik aktif kembali! 🌐 Sekarang semua orang udah bisa pakai bot.",
        );
    }

    if (arg === "status") {
        const statusText = getPublic()
            ? "Sekarang lagi di mode *Publik* (Selfmode *OFF*) — semua bisa pakai bot. 🌐"
            : "Sekarang lagi di mode *Pribadi* (Selfmode *ON*) — khusus owner & bot aja. 🔒";
        return replyText(bot, from, msg, statusText);
    }

    return replyText(
        bot,
        from,
        msg,
        `Formatnya kurang pas nih. Coba pakai salah satu opsi ini:\n• ${usedPrefix}${cmd} on\n• ${usedPrefix}${cmd} off\n• ${usedPrefix}${cmd} status`,
    );
};