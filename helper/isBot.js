const { extractJidNumber, isSameJid } = require("../lib/jid");

module.exports = function isBot(bot, jid) {
    if (!jid) return false;

    const botJid = bot?.user?.id || "";
    const botLid = bot?.user?.lid || "";
    const botNumber = String(global.botNumber || "").replace(/\D/g, "");
    const targetNumber = extractJidNumber(jid).replace(/\D/g, "");

    if (botJid && isSameJid(jid, botJid)) return true;
    if (botLid && isSameJid(jid, botLid)) return true;
    if (botNumber && targetNumber && targetNumber === botNumber) return true;

    const botJidNum = extractJidNumber(botJid).replace(/\D/g, "");
    return Boolean(botJidNum && targetNumber && targetNumber === botJidNum);
};