const { downloadMediaMessage } = require("@rexxhayanasi/elaina-baileys");

const CONTEXT_MESSAGE_KEYS = [
    "extendedTextMessage",
    "imageMessage",
    "videoMessage",
    "documentMessage",
    "audioMessage",
    "stickerMessage",
    "buttonsResponseMessage",
    "templateButtonReplyMessage",
    "listResponseMessage",
    "interactiveResponseMessage",
];

function unwrapMessageContent(content) {
    let current = content;
    for (let i = 0; i < 6 && current; i++) {
        if (current.ephemeralMessage?.message) {
            current = current.ephemeralMessage.message;
        } else if (current.viewOnceMessage?.message) {
            current = current.viewOnceMessage.message;
        } else if (current.viewOnceMessageV2?.message) {
            current = current.viewOnceMessageV2.message;
        } else if (current.viewOnceMessageV2Extension?.message) {
            current = current.viewOnceMessageV2Extension.message;
        } else if (current.documentWithCaptionMessage?.message) {
            current = current.documentWithCaptionMessage.message;
        } else {
            break;
        }
    }
    return current;
}

function getContextInfo(msg) {
    const content = unwrapMessageContent(msg?.message);
    if (!content || typeof content !== "object") return null;

    for (const key of CONTEXT_MESSAGE_KEYS) {
        if (content[key]?.contextInfo) {
            return content[key].contextInfo;
        }
    }

    for (const value of Object.values(content)) {
        if (value && typeof value === "object" && value.contextInfo) {
            return value.contextInfo;
        }
    }

    return null;
}

function getQuotedMessage(msg, { unwrap = false } = {}) {
    const quoted = getContextInfo(msg)?.quotedMessage || null;
    return unwrap ? unwrapMessageContent(quoted) : quoted;
}

function getTargetMessage(msg, { unwrap = false } = {}) {
    const contextInfo = getContextInfo(msg);
    const quoted = contextInfo?.quotedMessage || null;

    if (quoted) {
        const message = unwrap ? unwrapMessageContent(quoted) : quoted;
        return {
            ...msg,
            key: {
                ...(msg?.key || {}),
                id: contextInfo.stanzaId || msg?.key?.id,
                participant:
                    contextInfo.participant || msg?.key?.participant,
                fromMe: false,
            },
            message,
        };
    }

    const rawContent = msg?.message;
    const message = unwrap ? unwrapMessageContent(rawContent) : rawContent;
    return { ...msg, message };
}

async function downloadMediaBuffer(bot, targetMsg) {
    return downloadMediaMessage(
        targetMsg,
        "buffer",
        {},
        {
            logger: undefined,
            reuploadRequest: bot.updateMediaMessage,
        },
    );
}

async function replyText(bot, from, msg, text) {
    return bot.sendMessage(from, { text }, { quoted: msg });
}

module.exports = {
    unwrapMessageContent,
    getContextInfo,
    getQuotedMessage,
    getTargetMessage,
    downloadMediaBuffer,
    replyText,
};
