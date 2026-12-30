const chalk = require("chalk");
const { getPublic, isOwnerOrBot } = require("./modules/access");
const { getContextInfo, replyText } = require("./modules/messageHelper");
const getText = require("./modules/getText");
const { incrementCommandCount } = require("./lib/botState");
const commands = require("./command/command.js");

require("./setting");

function parseCommand(rawBody) {
    if (!rawBody || typeof rawBody !== "string") return null;

    const body = rawBody.trimStart();
    if (!body) return null;

    const prefixes = (
        Array.isArray(global.prefix) ? global.prefix : [global.prefix]
    )
        .filter((p) => typeof p === "string" && p.length > 0)
        .sort((a, b) => b.length - a.length);

    const usedPrefix = prefixes.find((p) => body.startsWith(p));
    if (!usedPrefix) return null;

    const withoutPrefix = body.slice(usedPrefix.length).trimStart();
    if (!withoutPrefix) return null;

    const match = withoutPrefix.match(/^(\S+)(?:\s+([\s\S]*))?$/);
    if (!match) return null;

    const cmd = match[1].toLowerCase();
    const text = (match[2] || "").trim();
    const args = text ? text.split(/\s+/) : [];

    return { usedPrefix, cmd, text, args };
}

module.exports = async (bot, msg) => {
    const rawBody = getText(msg);
    const parsed = parseCommand(rawBody);
    if (!parsed) return;

    const { usedPrefix, cmd, text, args } = parsed;
    const from = msg?.key?.remoteJid;
    if (!from) return;

    const sender = msg.key.participant || msg.key.remoteJid;
    const contextInfo = getContextInfo(msg);
    const mentions = contextInfo?.mentionedJid || [];

    if (!getPublic() && !isOwnerOrBot(msg)) return;

    const ctx = {
        sender,
        args,
        text,
        mentions,
        contextInfo,
        usedPrefix,
        cmd,
    };

    try {
        let executed = true;
        switch (cmd) {
            case "ping":
                await commands.ping(bot, from, msg, ctx);
                break;
            case "menu":
                await commands.menu(bot, from, msg, ctx);
                break;
            case "saran":
                await commands.saran(bot, from, msg, ctx);
                break;
            case "s":
            case "stic":
            case "sticker":
                await commands.sticker(bot, from, msg, ctx);
                break;
            case "brat":
                await commands.brat(bot, from, msg, ctx);
                break;
            case "smeme":
                await commands.smeme(bot, from, msg, ctx);
                break;
            case "sa":
            case "stickeraudio":
                await commands.stickeraudio(bot, from, msg, ctx);
                break;
            case "preview":
                await commands.game(bot, from, msg, ctx);
                break;
            case "selfmode":
                await commands.selfmode(bot, from, msg, ctx);
                break;
            case "admin":
                await commands.admin(bot, from, msg, ctx);
                break;
            case "unadmin":
                await commands.unAdmin(bot, from, msg, ctx);
                break;
            case "close":
                await commands.close(bot, from, msg, ctx);
                break;
            case "del":
                await commands.del(bot, from, msg, ctx);
                break;
            case "icon":
            case "newicon":
                await commands.newicon(bot, from, msg, ctx);
                break;
            case "open":
                await commands.open(bot, from, msg, ctx);
                break;
            case "redesk":
                await commands.redesk(bot, from, msg, ctx);
                break;
            case "rename":
                await commands.rename(bot, from, msg, ctx);
                break;
            case "pin":
            case "pinterest":
                await commands.pin(bot, from, msg, ctx);
                break;
            case "spotify": 
                await commands.spotify(bot, from, msg, ctx);
                break
            case "web": 
                await commands.spotify(bot, from, msg, ctx);
                break
            case "tiktok":
            case "tt":
                await commands.tt(bot, from, msg, ctx);
                break
            case "id": {
                const key = msg.key || {};
                const jid = key.participant || key.remoteJid || sender;
                const lid =
                    key.participantAlt ||
                    key.remoteJidAlt ||
                    msg.participantAlt ||
                    null;

                const infoText = [
                    "🆔 *Info ID Kamu*",
                    `• JID: ${jid}`,
                    `• LID: ${lid || "Belum terdeteksi di pesan ini"}`,
                ].join("\n");

                await replyText(bot, from, msg, infoText);
                break;
            }
            case "capcut":
                await commands.capcut(bot, from, msg, ctx)
                break
                
            default:
                executed = false;
                break;
        }

        if (executed) {
            incrementCommandCount();
        }
    } catch (err) {
        console.error(chalk.red("Error command:"), err);
    }
};

module.exports.parseCommand = parseCommand;
