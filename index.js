const { installConsoleHook } = require("./lib/logger");
installConsoleHook("bot");

// Impor Modul
const {
    makeWASocket,
    useMultiFileAuthState,
    fetchLatestBaileysVersion,
    Browsers,
    DisconnectReason,
    isJidGroup,
} = require("@rexxhayanasi/elaina-baileys");

const pino = require("pino");
const rl = require("readline");
const chalk = require("chalk");
const qrcode = require("qrcode-terminal");
const fs = require("fs");
const path = require("path");

// Impor Modul Buatan
const getText = require("./modules/getText");
const tips = require("./modules/tips");
const { readJsonFile, writeJsonFile } = require("./modules/jsonStore");
const { createContactStore } = require("./lib/contactStore");
const { handleGroupParticipantsUpdate } = require("./lib/groupGreeting");
const { randomBold } = require("./lib/consoleStyle");
const { publishState } = require("./lib/botState");
const { extractJidNumber } = require("./lib/jid");
const handleCommand = require("./command");

// Instalasi Pengaturan
const settingPath = path.join(__dirname, "setting.js");
require("./setting");

// File/Folder Path
const dbDir = path.join(__dirname, "database");

if (!fs.existsSync(dbDir)) {
    console.error(
        chalk.bold.red(
            "Error: Folder Database tidak ditemukan! Pastikan folder database tersedia.",
        ),
    );
    process.exit(1);
}

// <--------- GROUP DATABASE ---------->
const groupDbPath = path.join(dbDir, "groups.json");
const groupDb = readJsonFile(groupDbPath, {});
let groupSaveTimer = null;
let groupDirty = false;

function flushGroupDb() {
    if (groupSaveTimer) {
        clearTimeout(groupSaveTimer);
        groupSaveTimer = null;
    }
    if (!groupDirty) return;
    groupDirty = false;
    writeJsonFile(groupDbPath, groupDb);
}

function saveGroupDb() {
    groupDirty = true;
    if (groupSaveTimer) return;
    groupSaveTimer = setTimeout(() => {
        groupSaveTimer = null;
        flushGroupDb();
    }, 2000);
    if (typeof groupSaveTimer.unref === "function") {
        groupSaveTimer.unref();
    }
}

// <--------- CONTACT NAME DATABASE ---------->
const contactDbPath = path.join(dbDir, "contacts.json");
const contactStore = createContactStore(contactDbPath);

let activeBot = null;
let reconnectTimer = null;
let pairingTimer = null;
let isShuttingDown = false;
let isReconnecting = false;

function flushAllStores() {
    flushGroupDb();
    contactStore.flush();
}

function cleanupBotInstance() {
    if (pairingTimer) {
        clearTimeout(pairingTimer);
        pairingTimer = null;
    }
    if (activeBot) {
        try {
            activeBot.ev.removeAllListeners();
            activeBot.ws?.close?.();
        } catch {
            // Abaikan error cleanup socket lama
        }
        activeBot = null;
    }
}

function gracefulShutdown(signal) {
    if (isShuttingDown) return;
    isShuttingDown = true;

    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }

    console.log(`[System] Menerima sinyal ${signal}, menghentikan bot...`);
    cleanupBotInstance();
    flushAllStores();
    publishState({
        connection: "disconnected",
        pairingCode: null,
        qrAvailable: false,
                qrText: null,
    });
    process.exit(0);
}

process.once("SIGINT", () => gracefulShutdown("SIGINT"));
process.once("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.once("beforeExit", flushAllStores);

process.on("unhandledRejection", (reason) => {
    console.error("[UnhandledRejection]", reason);
});

process.on("uncaughtException", (err) => {
    console.error("[UncaughtException]", err);
    flushAllStores();
    publishState({ connection: "disconnected" });
    process.exit(1);
});

// <--------- WELCOME & FAREWELL GROUPS ---------->
// PENTING: ID Grup WhatsApp WAJIB berakhiran "@g.us", BUKAN "@lid"
// Contoh: ["120363123456789012@g.us"]
const welcomeGroups = ["120363415708013507@g.us"];
const farewellGroups = ["120363415708013507@g.us"];

// Fungsi simpan nomor wa ke setting.js
function saveBotNumber(nomor) {
    const settingCode = fs.readFileSync(settingPath, "utf8");

    const updatedCode = settingCode.replace(
        /^global\.botNumber\s*=.*;?\s*$/m,
        `global.botNumber = ${JSON.stringify(nomor)};`,
    );

    if (updatedCode === settingCode) {
        throw new Error(
            "Deklarasi global.botNumber tidak ditemukan di setting.js",
        );
    }

    fs.writeFileSync(settingPath, updatedCode, "utf8");
    global.botNumber = nomor;
}

// Input
const question = (prompt) => {
    if (!process.stdin.isTTY) {
        return Promise.resolve("");
    }
    process.stdout.write(prompt);
    const iface = rl.createInterface({
        input: process.stdin,
        output: process.stdout,
    });

    return new Promise((resolve) =>
        iface.question("", (ans) => {
            iface.close();
            resolve(ans);
        }),
    );
};

publishState({
    startedAt: new Date().toISOString(),
    connection: "connecting",
    waUser: null,
    pairingCode: null,
    qrAvailable: false,
});

// Main function
const main = async () => {
    if (isShuttingDown) return;
    isReconnecting = false;
    cleanupBotInstance();

    publishState({ connection: "connecting" });

    const { state, saveCreds } = await useMultiFileAuthState("session");
    const { version } = await fetchLatestBaileysVersion();

    const bot = await makeWASocket({
        logger: pino({ level: "silent" }),
        auth: state,
        browser: Browsers.ubuntu("Chrome"),
        version,
        syncFullHistory: false,
        generateHighQualityLinkPreview: true,
    });

    activeBot = bot;
    bot.ev.on("creds.update", saveCreds);

    if (global.usePairingCode && !bot.authState.creds.registered) {
        tips();
        pairingTimer = setTimeout(async () => {
            pairingTimer = null;
            if (isShuttingDown || activeBot !== bot) return;
            try {
                let nomorBot = global.botNumber;

                if (!nomorBot) {
                    console.log(
                        chalk.yellow("Nomor ini bakal disimpan di setting.js"),
                    );

                    nomorBot = await question(
                        "Masukan nomor bot (hanya angka): ",
                    );
                    nomorBot = nomorBot.replace(/[^0-9]/g, "");

                    if (!nomorBot) {
                        throw new Error(
                            "Nomor bot kosong! Isi global.botNumber di setting.js melalui dashboard.",
                        );
                    }

                    saveBotNumber(nomorBot);

                    console.log(
                        chalk.green(
                            "Nomor bot berhasil disimpan ke setting.js!",
                        ),
                    );
                }

                let customPairing = global.pairingCode
                    ? String(global.pairingCode)
                          .replace(/[^A-Za-z0-9]/g, "")
                          .toUpperCase()
                    : null;

                if (customPairing && customPairing.length !== 8) {
                    console.warn(
                        chalk.yellow(
                            `Warning: Custom pairing code "${global.pairingCode}" memiliki panjang ${customPairing.length} karakter (harus tepat 8). Beralih ke kode acak bawaan WhatsApp...`,
                        ),
                    );
                    customPairing = null;
                }

                const code = customPairing
                    ? await bot.requestPairingCode(nomorBot, customPairing)
                    : await bot.requestPairingCode(nomorBot);

                publishState({
                    connection: "pairing",
                    pairingCode: code,
                    qrAvailable: false,
                });

                console.log(
                    chalk.green(
                        `Pairing Code kamu adalah: ${chalk.bold(code)}`,
                    ),
                );
            } catch (err) {
                console.error(chalk.red("ERROR PAIRING:"), err?.message || err);
            }
        }, 3000);
    }

    bot.ev.on("connection.update", (update) => {
        if (activeBot !== bot) return;
        const { connection, qr, lastDisconnect } = update;

        if (qr && !global.usePairingCode) {
            tips();
            publishState({ connection: "qr", qrAvailable: true, qrText: qr });
            console.log("Scan barcode ini ke WhatsApp kamu:");
            qrcode.generate(qr, { small: true });
        }

        if (connection === "open") {
            isReconnecting = false;
            const userId = bot.user?.id || null;
            publishState({
                connection: "connected",
                pairingCode: null,
                qrAvailable: false,
                waUser: {
                    id: userId,
                    name: bot.user?.name || global.botName || "Rayz",
                    phone: extractJidNumber(userId) || global.botNumber || null,
                },
            });
            console.log(chalk.green("WhatsApp terhubung!"));
        }

        if (connection === "close") {
            const shouldReconnect =
                lastDisconnect?.error?.output?.statusCode !==
                DisconnectReason.loggedOut;
            console.error(chalk.red("Koneksi terputus!"));

            if (shouldReconnect && !isShuttingDown) {
                publishState({ connection: "reconnecting" });
                if (!isReconnecting) {
                    isReconnecting = true;
                    reconnectTimer = setTimeout(() => {
                        reconnectTimer = null;
                        main().catch((err) => {
                            isReconnecting = false;
                            console.error(
                                chalk.red("Reconnect error:"),
                                err,
                            );
                        });
                    }, 1500);
                }
            } else if (!shouldReconnect) {
                flushAllStores();
                publishState({
                    connection: "logged_out",
                    waUser: null,
                    pairingCode: null,
                    qrAvailable: false,
                });
                console.error(
                    chalk.red(
                        "Session keluar (Logged Out), silakan hapus folder session dan pair ulang.",
                    ),
                );
            }
        }
    });

    bot.ev.on("contacts.upsert", contactStore.handleContactsUpdate);
    bot.ev.on("contacts.update", contactStore.handleContactsUpdate);
    bot.ev.on("messaging-history.set", ({ contacts }) => {
        if (Array.isArray(contacts)) {
            contactStore.handleContactsUpdate(contacts);
        }
    });

    // <--------- MEMBER WELCOME & FAREWELL ---------->
    bot.ev.on("group-participants.update", (update) =>
        handleGroupParticipantsUpdate(bot, update, {
            welcomeGroups,
            farewellGroups,
            contactStore,
        }),
    );

    bot.ev.on("messages.upsert", async ({ messages, type }) => {
        if (type !== "notify") return;

        for (const msg of messages) {
            const from = msg?.key?.remoteJid;
            if (!from) continue;

            const isGroup = isJidGroup(from);
            const senderJid = isGroup
                ? msg.key.participant || msg.participant
                : from;
            const senderName =
                msg.pushName || senderJid?.split("@")[0] || "Tanpa Nama";

            if (msg.pushName && !msg.key.fromMe) {
                contactStore.saveContactName(
                    [
                        senderJid,
                        msg.key.participantAlt,
                        msg.key.remoteJidAlt,
                        msg.participantAlt,
                    ],
                    msg.pushName,
                );
            }

            let groupName = "";
            if (isGroup) {
                if (groupDb[from]) {
                    groupName = groupDb[from];
                } else {
                    try {
                        const metadata = await bot.groupMetadata(from);
                        groupName = metadata.subject;
                        groupDb[from] = groupName;
                        saveGroupDb();
                    } catch {
                        groupName = "Grup WhatsApp";
                    }
                }
            }

            const text = getText(msg);
            if (text) {
                if (isGroup) {
                    console.log(
                        randomBold(
                            `Grup: [${chalk.cyan(groupName)} | ${chalk.gray(from)}] | Pengirim: ${chalk.yellow(senderName)} | Pesan: ${text}`,
                        ),
                    );
                } else {
                    console.log(
                        randomBold(
                            `Pribadi | Pengirim: ${chalk.yellow(senderName)} | Pesan: ${text}`,
                        ),
                    );
                }
            }

            try {
                await handleCommand(bot, msg);
            } catch (err) {
                console.error(chalk.red("Unhandled command error:"), err);
            }
        }
    });
};

// Jalankan fungsi main
main().catch((err) => {
    console.error(chalk.red("Fatal main error:"), err);
    publishState({ connection: "disconnected" });
});
