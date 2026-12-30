const path = require("path");
const { readJsonFile, writeJsonFile } = require("../modules/jsonStore");
const { LOG_DIR } = require("./logger");

const STATE_FILE = path.join(LOG_DIR, "bot-state.json");

const defaultState = {
    pid: null,
    connection: "disconnected",
    waUser: null,
    startedAt: null,
    updatedAt: null,
    totalCommands: 0,
    lastCommandAt: null,
    pairingCode: null,
    qrAvailable: false,
};

let currentState = {
    ...defaultState,
    ...readJsonFile(STATE_FILE, {}),
    pid: process.pid,
};

function publishState(patch = {}) {
    currentState = {
        ...currentState,
        ...patch,
        pid: process.pid,
        updatedAt: new Date().toISOString(),
    };

    try {
        writeJsonFile(STATE_FILE, currentState);
    } catch {
        // Abaikan jika gagal menulis state sementara
    }

    if (typeof process.send === "function") {
        try {
            process.send({ type: "bot:state", state: currentState });
        } catch {
            // Channel IPC mungkin sudah tertutup saat shutdown
        }
    }

    return currentState;
}

function getState() {
    return currentState;
}

function incrementCommandCount() {
    return publishState({
        totalCommands: (currentState.totalCommands || 0) + 1,
        lastCommandAt: new Date().toISOString(),
    });
}

module.exports = {
    STATE_FILE,
    publishState,
    getState,
    incrementCommandCount,
};
