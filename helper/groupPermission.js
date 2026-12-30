const { isJidGroup } = require("@rexxhayanasi/elaina-baileys");
const { replyText } = require("../modules/messageHelper");
const { extractJidNumber } = require("../lib/jid");
const isAdmin = require("./isAdmin");
const isOwner = require("./isOwner");
const isBot = require("./isBot");

async function requireGroupAdmin(bot, from, msg, sender) {
    if (!isJidGroup(from)) {
        await replyText(
            bot,
            from,
            msg,
            "Ups, perintah ini cuma bisa dipakai di dalam grup ya! 👥",
        );
        return false;
    }

    const senderIsPrivileged =
        isOwner(msg) || isOwner(sender) || isBot(bot, sender);
    if (senderIsPrivileged) return true;

    const senderIsAdmin = await isAdmin(bot, from, sender);
    if (!senderIsAdmin) {
        await replyText(
            bot,
            from,
            msg,
            "Maaf ya, perintah ini khusus buat admin grup aja. 🛡️",
        );
        return false;
    }

    return true;
}

async function changeGroupAdminRole(
    bot,
    from,
    msg,
    { sender, mentions = [], contextInfo = null, usedPrefix = ".", cmd = "" } = {},
    action,
) {
    if (!(await requireGroupAdmin(bot, from, msg, sender))) return;

    const isPromote = action === "promote";
    const usageCmd = cmd || (isPromote ? "admin" : "unadmin");

    const target =
        mentions?.[0] ||
        (contextInfo?.quotedMessage ? contextInfo.participant : null);

    if (!target) {
        return replyText(
            bot,
            from,
            msg,
            `⚠️Tidak ada target yang dipilih\n\nCoba ketik: ${usedPrefix}${usageCmd} @anggota (atau balas pesannya langsung)\nContoh: ${usedPrefix}${usageCmd} @6281234567890`,
        );
    }

    if (isBot(bot, target)) {
        return replyText(
            bot,
            from,
            msg,
            "⚠️ Bot tidak bisa di targetkan",
        );
    }

    if (isOwner(target)) {
        return replyText(
            bot,
            from,
            msg,
            "⚠️ Owner tidak bisa di targetkan",
        );
    }

    const targetIsAdmin = await isAdmin(bot, from, target);
    const senderNum = extractJidNumber(sender);
    const targetNum = extractJidNumber(target);
    const senderTag = `@${senderNum}`;
    const targetTag = `@${targetNum}`;

    if (isPromote && targetIsAdmin) {
        return bot.sendMessage(
            from,
            {
                text: `${targetTag} Memang admin grup`,
                mentions: [target],
            },
            { quoted: msg },
        );
    }

    if (!isPromote && !targetIsAdmin) {
        return bot.sendMessage(
            from,
            {
                text: `${targetTag} emang bukan admin grup saat ini.`,
                mentions: [target],
            },
            { quoted: msg },
        );
    }

    try {
        await bot.groupParticipantsUpdate(from, [target], action);

        const successText = isPromote
            ? `✅${senderTag} baru aja ngangkat ${targetTag} jadi admin grup.`
            : `✅${senderTag} udah nurunin ${targetTag} jadi anggota biasa lagi.`;

        await bot.sendMessage(from, {
            text: successText,
            mentions: [sender, target],
        });
    } catch (err) {
        console.error(`[${action.toUpperCase()} ERROR]`, err);

        const failText = isPromote
            ? "❌Waduh, gagal ngangkat jadi admin nih. Pastiin bot udah jadi admin grup dulu ya!"
            : "❌Gagal nurunin jabatan admin nih. Coba cek apakah bot udah jadi admin grup ya!";

        return replyText(bot, from, msg, failText);
    }
}

module.exports = {
    requireGroupAdmin,
    changeGroupAdminRole,
};
