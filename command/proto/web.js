const crypto = require("crypto");
const {
    generateWAMessageFromContent,
    proto,
    WAProto,
} = require("@rexxhayanasi/elaina-baileys");

function buildLiquidGlassGameHtml() {
    return `html5`;
}

module.exports = async (bot, from, msg) => {
    try {
        const MessageProto = (proto || WAProto)?.Message;
        if (!MessageProto || typeof generateWAMessageFromContent !== "function") {
            throw new Error(
                "Proto / generateWAMessageFromContent tidak ditemukan di @rexxhayanasi/elaina-baileys",
            );
        }

        const userJid = bot.user?.id || bot.authState?.creds?.me?.id;
        const responseId = crypto.randomUUID
            ? crypto.randomUUID()
            : crypto.randomBytes(16).toString("hex");

        const htmlPayload = buildLiquidGlassGameHtml();

        const unifiedResponsePayload = {
            __typename: "GenAIUnifiedResponse",
            response_id: responseId,
            sections: [
                {
                    __typename: "GenAIUnifiedResponseSection",
                    view_model: {
                        __typename: "GenAISingleLayoutViewModel",
                        primitive: {
                            __typename: "GenAIaeacdsnwHtmlPrimitive",
                            payload: htmlPayload,
                            trusted_sources: [],
                        },
                    },
                },
            ],
        };

        const rawMessage = MessageProto.fromObject({
            messageContextInfo: {
                deviceListMetadata: {},
                deviceListMetadataVersion: 2,
                botMetadata: {
                    messageDisclaimerText: "Rayz • Liquid Glass Game",
                    botResponseId: responseId,
                },
            },
            botForwardedMessage: {
                message: {
                    richResponseMessage: {
                        messageType: 1,
                        submessages: [
                            {
                                messageType: 2,
                                messageText:
                                    "Hello World — Perangkat WhatsApp Anda belum mendukung preview HTML inline.",
                            },
                        ],
                        unifiedResponse: {
                            data: Buffer.from(
                                JSON.stringify(unifiedResponsePayload),
                            ).toString("base64"),
                        },
                        contextInfo: {
                            forwardingScore: 1,
                            isForwarded: true,
                            forwardedAiBotMessageInfo: {
                                botJid: "867051314767696@bot",
                            },
                            forwardOrigin: 4,
                        },
                    },
                },
            },
        });

        const waMsg = generateWAMessageFromContent(from, rawMessage, {
            userJid,
        });

        await bot.relayMessage(from, waMsg.message, {
            messageId: waMsg.key.id,
        });

        // Stage-2 edit (MESSAGE_EDIT type 14) agar klien kompatibel langsung merender HTML
        const editRaw = MessageProto.fromObject({
            botForwardedMessage: {
                message: {
                    protocolMessage: {
                        key: {
                            remoteJid: from,
                            fromMe: true,
                            id: waMsg.key.id,
                        },
                        type: 14,
                        editedMessage: waMsg.message,
                    },
                },
            },
        });

        const editMsg = generateWAMessageFromContent(from, editRaw, {
            userJid,
        });

        await bot.relayMessage(from, editMsg.message, {
            messageId: editMsg.key.id,
        });
    } catch (err) {
        console.error("game error:", err);
        await bot.sendMessage(
            from,
            {
                text: "Yah, gagal ngirim pratinjau game HTML nih. Coba lagi sebentar ya! 🎮⚠️",
            },
            { quoted: msg },
        );
    }
};