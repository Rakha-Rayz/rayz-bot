const { areJidsSameUser, jidNormalizedUser } = require("@rexxhayanasi/elaina-baileys");

function normalizeJid(jid) {
    if (!jid || typeof jid !== "string") return null;
    if (typeof jidNormalizedUser === "function") {
        return jidNormalizedUser(jid);
    }
    const [userPart, server] = jid.split("@");
    if (!userPart || !server) return jid;
    return `${userPart.split(":")[0]}@${server}`;
}

function isSameJid(jidA, jidB) {
    if (!jidA || !jidB) return false;
    if (typeof areJidsSameUser === "function") {
        return areJidsSameUser(jidA, jidB);
    }
    return normalizeJid(jidA) === normalizeJid(jidB);
}

function extractJidNumber(jid) {
    return jid ? String(jid).split("@")[0].split(":")[0] : "";
}

function isSameIdentity(identityA, identityB) {
    if (!identityA || !identityB) return false;
    const listA = [identityA.id, identityA.lid, identityA.phoneNumber].filter(
        Boolean,
    );
    const listB = [identityB.id, identityB.lid, identityB.phoneNumber].filter(
        Boolean,
    );

    return listA.some((a) => listB.some((b) => isSameJid(a, b)));
}

function pickMentionJid(identity, isLidGroup) {
    if (!identity) return null;
    if (isLidGroup) {
        return identity.lid || identity.id || identity.phoneNumber;
    }
    return identity.phoneNumber || identity.id || identity.lid;
}

module.exports = {
    normalizeJid,
    isSameJid,
    extractJidNumber,
    isSameIdentity,
    pickMentionJid,
};
