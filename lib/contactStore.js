const { readJsonFile, writeJsonFile } = require("../modules/jsonStore");
const { normalizeJid } = require("./jid");

function createContactStore(contactDbPath, { saveDelayMs = 2000 } = {}) {
    const contactDb = readJsonFile(contactDbPath, {});
    let saveTimer = null;
    let dirty = false;

    function flush() {
        if (saveTimer) {
            clearTimeout(saveTimer);
            saveTimer = null;
        }
        if (!dirty) return;
        dirty = false;
        writeJsonFile(contactDbPath, contactDb);
    }

    function scheduleSave() {
        dirty = true;
        if (saveTimer) return;
        saveTimer = setTimeout(() => {
            saveTimer = null;
            flush();
        }, saveDelayMs);
        if (typeof saveTimer.unref === "function") {
            saveTimer.unref();
        }
    }

    function saveContactName(jids, name) {
        if (!name || typeof name !== "string") return;
        const cleanName = name.trim();
        if (!cleanName) return;

        let changed = false;
        const list = Array.isArray(jids) ? jids : [jids];

        for (const rawJid of list) {
            const jid = normalizeJid(rawJid);
            if (!jid) continue;

            if (contactDb[jid] !== cleanName) {
                contactDb[jid] = cleanName;
                changed = true;
            }
        }

        if (changed) {
            scheduleSave();
        }
    }

    function getContactName(jids = []) {
        for (const rawJid of jids) {
            const jid = normalizeJid(rawJid);
            if (jid && contactDb[jid]) {
                return contactDb[jid];
            }
        }
        return null;
    }

    function handleContactsUpdate(contacts = []) {
        for (const contact of contacts) {
            const name =
                contact?.name || contact?.notify || contact?.verifiedName;
            if (name) {
                saveContactName(
                    [contact.id, contact.lid, contact.phoneNumber],
                    name,
                );
            }
        }
    }

    return {
        saveContactName,
        getContactName,
        handleContactsUpdate,
        flush,
    };
}

module.exports = {
    createContactStore,
};
