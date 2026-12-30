require("../setting.js");
const { extractJidNumber } = require("../lib/jid");

function collectCandidateNumbers(input) {
    if (!input) return [];

    if (typeof input === "string") {
        const num = extractJidNumber(input).replace(/\D/g, "");
        return num ? [num] : [];
    }

    if (Array.isArray(input)) {
        return input.flatMap(collectCandidateNumbers);
    }

    if (typeof input === "object" && input.key) {
        return collectCandidateNumbers([
            input.key.participant,
            input.key.participantAlt,
            input.key.remoteJid,
            input.key.remoteJidAlt,
            input.participantAlt,
        ]);
    }

    return [];
}

function isOwner(senderOrMsg) {
    const owners = Array.isArray(global.owner)
        ? global.owner
        : [global.owner].filter(Boolean);

    const ownerNumbers = owners
        .map((owner) => String(owner).replace(/\D/g, ""))
        .filter(Boolean);

    if (!ownerNumbers.length) return false;

    const candidates = collectCandidateNumbers(senderOrMsg);
    return candidates.some((num) => ownerNumbers.includes(num));
}

module.exports = isOwner;
module.exports.collectCandidateNumbers = collectCandidateNumbers;