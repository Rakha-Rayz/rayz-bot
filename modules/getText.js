const TEXT_FIELDS = [
    "conversation",
    "text",
    "caption",
    "selectedDisplayText",
    "title",
    "description",
    "contentText",
];

function extractTextFromObject(obj) {
    if (!obj || typeof obj !== "object") return "";

    for (const field of TEXT_FIELDS) {
        if (typeof obj[field] === "string" && obj[field]) {
            return obj[field];
        }
    }

    for (const [key, value] of Object.entries(obj)) {
        if (key === "contextInfo") continue;
        if (value && typeof value === "object") {
            const result = extractTextFromObject(value);
            if (result) return result;
        }
    }

    return "";
}

function getText(msg) {
    const message = msg?.message;
    if (!message) return "";

    // 1. Cek Native Flow / Interactive Response (Tombol @rexxhayanasi/elaina-baileys)
    if (message.interactiveResponseMessage) {
        const nativeFlow =
            message.interactiveResponseMessage.nativeFlowResponseMessage;
        if (nativeFlow?.paramsJson) {
            try {
                const params = JSON.parse(nativeFlow.paramsJson);
                if (params.id) return params.id; // Mengembalikan id tombol (contoh: "#saran" atau ".ping")
            } catch {
                // Abaikan jika bukan JSON valid
            }
        }
    }

    // 2. Cek respon dari tipe tombol / list lainnya
    if (message.buttonsResponseMessage?.selectedButtonId) {
        return message.buttonsResponseMessage.selectedButtonId;
    }
    if (message.templateButtonReplyMessage?.selectedId) {
        return message.templateButtonReplyMessage.selectedId;
    }
    if (message.listResponseMessage?.singleSelectReply?.selectedRowId) {
        return message.listResponseMessage.singleSelectReply.selectedRowId;
    }

    // 3. Cek pesan teks & caption biasa
    return extractTextFromObject(message);
}

module.exports = getText;