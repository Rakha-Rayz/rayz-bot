const path = require("path");
const { readJsonFile, writeJsonFile } = require("./jsonStore");
const isOwner = require("../helper/isOwner");
const { collectCandidateNumbers } = isOwner;

const statePath = path.join(__dirname, "../database/stateSelfMode.json");

// on = public (semua bisa pakai), off = hanya owner & nomor bot
let isPublic = readJsonFile(statePath, { public: true }).public !== false;

function getPublic() {
    return isPublic;
}

function setPublic(value) {
    isPublic = Boolean(value);
    writeJsonFile(statePath, { public: isPublic });
}

function isOwnerOrBot(msg) {
    if (msg?.key?.fromMe) return true;
    if (isOwner(msg)) return true;

    const botNum = String(global.botNumber || "").replace(/\D/g, "");
    if (!botNum) return false;

    return collectCandidateNumbers(msg).includes(botNum);
}

module.exports = {
    getPublic,
    setPublic,
    isOwnerOrBot,
};