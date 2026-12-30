const fs = require("fs");
const os = require("os");
const path = require("path");

function generateTempId() {
    return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createTempPath(prefix, extension) {
    const ext = extension.startsWith(".") ? extension.slice(1) : extension;
    return path.join(os.tmpdir(), `${prefix}_${generateTempId()}.${ext}`);
}

function createTempDir(prefix) {
    const dir = path.join(os.tmpdir(), `${prefix}_${generateTempId()}`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}

function cleanupFiles(...targetPaths) {
    for (const targetPath of targetPaths) {
        if (!targetPath || !fs.existsSync(targetPath)) continue;
        try {
            const stat = fs.lstatSync(targetPath);
            if (stat.isDirectory()) {
                fs.rmSync(targetPath, { recursive: true, force: true });
            } else {
                fs.unlinkSync(targetPath);
            }
        } catch (err) {
            console.error("Cleanup error:", err.message);
        }
    }
}

module.exports = {
    generateTempId,
    createTempPath,
    createTempDir,
    cleanupFiles,
};
