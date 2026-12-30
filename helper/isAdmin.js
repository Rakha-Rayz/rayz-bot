const { isJidGroup } = require("@rexxhayanasi/elaina-baileys");
const { isSameJid } = require("../lib/jid");

module.exports = async function isAdmin(bot, from, target) {
    if (!from || !target || !isJidGroup(from)) return false;

    try {
        const metadata = await bot.groupMetadata(from);
        const participants = metadata?.participants || [];

        const participant = participants.find(
            (x) =>
                isSameJid(x?.id, target) ||
                isSameJid(x?.lid, target) ||
                isSameJid(x?.phoneNumber, target),
        );

        return (
            participant?.admin === "admin" ||
            participant?.admin === "superadmin"
        );
    } catch {
        return false;
    }
};