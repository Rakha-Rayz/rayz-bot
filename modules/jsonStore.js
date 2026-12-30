const fs = require("fs");
const path = require("path");

function readJsonFile(filePath, fallback = {}) {
    if (!fs.existsSync(filePath)) {
        return fallback;
    }

    try {
        const raw = fs.readFileSync(filePath, "utf8");
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

function writeJsonFile(filePath, data) {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmpPath, filePath);
}

module.exports = {
    readJsonFile,
    writeJsonFile,
};
