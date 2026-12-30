const fs = require("fs");
const path = require("path");

const SETTING_PATH = path.join(__dirname, "../setting.js");

const ALLOWED_KEYS = {
    owner: "array",
    admin: "array",
    author: "string",
    botName: "string",
    prefix: "array",
    usePairingCode: "boolean",
    botNumber: "string",
    pairingCode: "nullable_string",
};

function readConfig() {
    if (!fs.existsSync(SETTING_PATH)) {
        throw new Error("File setting.js tidak ditemukan.");
    }

    delete require.cache[require.resolve(SETTING_PATH)];
    require(SETTING_PATH);

    return {
        owner: Array.isArray(global.owner) ? global.owner : [],
        admin: Array.isArray(global.admin) ? global.admin : [],
        author: String(global.author || ""),
        botName: String(global.botName || ""),
        prefix: Array.isArray(global.prefix) ? global.prefix : ["."],
        usePairingCode: Boolean(global.usePairingCode),
        botNumber: String(global.botNumber || ""),
        pairingCode: global.pairingCode ? String(global.pairingCode) : null,
    };
}

function validateAndFormat(key, value, type) {
    if (type === "array") {
        const arr = Array.isArray(value)
            ? value.map((v) => String(v).trim()).filter(Boolean)
            : String(value || "")
                  .split(",")
                  .map((v) => v.trim())
                  .filter(Boolean);
        return JSON.stringify(arr);
    }

    if (type === "boolean") {
        if (typeof value !== "boolean") {
            throw new Error(`Nilai '${key}' harus boolean (true/false).`);
        }
        return value ? "true" : "false";
    }

    if (type === "nullable_string") {
        if (value === null || value === undefined || String(value).trim() === "") {
            return "null";
        }
        const cleaned = String(value).trim();
        if (key === "pairingCode" && cleaned.length !== 8) {
            throw new Error("pairingCode harus tepat 8 karakter atau kosong/null.");
        }
        return JSON.stringify(cleaned);
    }

    const str = String(value ?? "").trim();
    if (key === "botNumber" && str && !/^\d{7,16}$/.test(str)) {
        throw new Error("botNumber hanya boleh berisi 7-16 digit angka.");
    }
    return JSON.stringify(str);
}

function updateConfig(updates) {
    if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
        throw new Error("Payload konfigurasi tidak valid.");
    }

    let content = fs.readFileSync(SETTING_PATH, "utf8");
    const appliedKeys = [];

    for (const [key, rawValue] of Object.entries(updates)) {
        const type = ALLOWED_KEYS[key];
        if (!type) {
            throw new Error(`Konfigurasi '${key}' tidak diizinkan.`);
        }

        const formatted = validateAndFormat(key, rawValue, type);
        const regex = new RegExp(
            `^(global\\.${key}\\s*=\\s*)([^;\\n]+)(;?)([ \\t]*//.*)?$`,
            "m",
        );

        if (regex.test(content)) {
            content = content.replace(regex, (_, p1, _old, semi, comment) => {
                return `${p1}${formatted}${semi || ";"}${comment || ""}`;
            });
        } else {
            if (content.length && !content.endsWith("\n")) content += "\n";
            content += `global.${key} = ${formatted};\n`;
        }
        appliedKeys.push(key);
    }

    if (appliedKeys.length === 0) {
        throw new Error("Tidak ada konfigurasi yang diubah.");
    }

    fs.writeFileSync(SETTING_PATH, content, "utf8");
    return readConfig();
}

module.exports = {
    readConfig,
    updateConfig,
};
