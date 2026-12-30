const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { EventEmitter } = require("events");
const { readJsonFile, writeJsonFile } = require("../modules/jsonStore");
const { LOG_DIR, initLogger } = require("../lib/logger");
const { STATE_FILE } = require("../lib/botState");

const ROOT_DIR = path.join(__dirname, "..");
const ENTRY_FILE = path.join(ROOT_DIR, "index.js");
const PKG_FILE = path.join(ROOT_DIR, "package.json");
const CHANGELOG_FILE = path.join(ROOT_DIR, "changelog.md");
const PID_FILE = path.join(LOG_DIR, "rayz.pid");
const SESSION_DIR = path.join(ROOT_DIR, "session");
const SESSION_CREDS = path.join(SESSION_DIR, "creds.json");

function isPidAlive(pid) {
    if (!pid || !Number.isInteger(pid) || pid <= 0) return false;
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

function readPackageVersion() {
    try {
        const pkg = JSON.parse(fs.readFileSync(PKG_FILE, "utf8"));
        return pkg.version || "unknown";
    } catch {
        return "unknown";
    }
}

function formatChangelogDate(date = new Date()) {
    const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    const d = String(date.getDate()).padStart(2, "0");
    const m = months[date.getMonth()];
    const y = date.getFullYear();
    return `${d}/${m}/${y}`;
}

class BotManager extends EventEmitter {
    constructor(logService) {
        super();
        this.setMaxListeners(100);
        this.logService = logService;
        this.child = null;
        this.externalPid = null;
        this.transitioning = false;
        this.stateWatcher = null;
        this.lastBotState = {};
        initLogger();
    }

    init() {
        this.syncExistingProcess();
        this.refreshBotState();

        try {
            this.stateWatcher = fs.watch(LOG_DIR, (_eventType, filename) => {
                if (filename === "bot-state.json") {
                    this.refreshBotState();
                    this.emitStatus();
                }
            });
            this.stateWatcher.on("error", () => {});
        } catch {
            // Abaikan jika fs.watch tidak tersedia
        }
    }

    destroy() {
        if (this.stateWatcher) {
            this.stateWatcher.close();
            this.stateWatcher = null;
        }
    }

    syncExistingProcess() {
        if (this.child && !this.child.killed && this.child.exitCode === null) {
            return;
        }
        try {
            if (!fs.existsSync(PID_FILE)) {
                this.externalPid = null;
                return;
            }
            const raw = fs.readFileSync(PID_FILE, "utf8").trim();
            const pid = Number.parseInt(raw, 10);
            if (isPidAlive(pid) && pid !== process.pid) {
                this.externalPid = pid;
            } else {
                this.externalPid = null;
                fs.unlinkSync(PID_FILE);
            }
        } catch {
            this.externalPid = null;
        }
    }

    getActivePid() {
        if (this.child && this.child.exitCode === null && !this.child.killed) {
            return this.child.pid;
        }
        this.syncExistingProcess();
        return this.externalPid;
    }

    isRunning() {
        const pid = this.getActivePid();
        return isPidAlive(pid);
    }

    refreshBotState() {
        this.lastBotState = readJsonFile(STATE_FILE, {});
        return this.lastBotState;
    }

    getStatus() {
        const running = this.isRunning();
        const pid = running ? this.getActivePid() : null;
        const botState = this.refreshBotState();

        const startedAt = running && botState.startedAt ? botState.startedAt : null;
        const uptimeSec =
            running && startedAt
                ? Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000))
                : 0;

        const memUsage = process.memoryUsage();
        const isTermux = Boolean(
            process.env.TERMUX_VERSION ||
                (process.env.PREFIX && process.env.PREFIX.includes("com.termux")),
        );

        return {
            version: readPackageVersion(),
            process: {
                running,
                pid,
                managed: Boolean(this.child && this.child.exitCode === null),
                transitioning: this.transitioning,
                startedAt,
                uptimeSec,
            },
            whatsapp: {
                connection: running ? botState.connection || "connecting" : "disconnected",
                sessionPaired: fs.existsSync(SESSION_CREDS),
                waUser: running ? botState.waUser || null : null,
                pairingCode: running ? botState.pairingCode || null : null,
                qrAvailable: running ? Boolean(botState.qrAvailable) : false,
                qrText: running ? botState.qrText || null : null,
            },
            metrics: {
                totalCommands: Number(botState.totalCommands || 0),
                lastCommandAt: botState.lastCommandAt || null,
            },
            runtime: {
                nodeVersion: process.version,
                platform: process.platform,
                arch: process.arch,
                isTermux,
                osUptimeSec: Math.floor(os.uptime()),
                serverUptimeSec: Math.floor(process.uptime()),
                memory: {
                    rssMb: Math.round(memUsage.rss / 1024 / 1024),
                    freeMb: Math.round(os.freemem() / 1024 / 1024),
                    totalMb: Math.round(os.totalmem() / 1024 / 1024),
                },
                cpuCount: os.cpus().length,
            },
        };
    }

    emitStatus() {
        this.emit("status", this.getStatus());
    }

    pipeStreamToRawLog(stream) {
        let buffer = "";
        stream.on("data", (chunk) => {
            buffer += chunk.toString("utf8");
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() || "";
            for (const line of lines) {
                if (line.trim()) {
                    this.logService.appendRawLine(line);
                }
            }
        });
        stream.on("end", () => {
            if (buffer.trim()) {
                this.logService.appendRawLine(buffer);
            }
        });
    }

    async start() {
        if (this.transitioning) {
            throw new Error("Proses bot sedang dalam masa transisi, tunggu sebentar.");
        }
        if (this.isRunning()) {
            return {
                alreadyRunning: true,
                status: this.getStatus(),
            };
        }
        if (!fs.existsSync(ENTRY_FILE)) {
            throw new Error("File index.js tidak ditemukan.");
        }

        this.transitioning = true;
        this.emitStatus();

        try {
            const child = spawn(process.execPath, [ENTRY_FILE], {
                cwd: ROOT_DIR,
                stdio: ["ignore", "pipe", "pipe", "ipc"],
                env: {
                    ...process.env,
                    FORCE_COLOR: "0",
                },
            });

            this.child = child;
            this.externalPid = null;
            fs.writeFileSync(PID_FILE, String(child.pid), "utf8");

            this.pipeStreamToRawLog(child.stdout);
            this.pipeStreamToRawLog(child.stderr);

            child.on("message", (msg) => {
                if (msg && msg.type === "bot:state" && msg.state) {
                    this.lastBotState = msg.state;
                    this.emitStatus();
                }
            });

            child.on("exit", (code, signal) => {
                if (this.child === child) {
                    this.child = null;
                }
                try {
                    if (fs.existsSync(PID_FILE)) {
                        const saved = fs.readFileSync(PID_FILE, "utf8").trim();
                        if (saved === String(child.pid)) {
                            fs.unlinkSync(PID_FILE);
                        }
                    }
                } catch {
                    // Abaikan error hapus PID
                }

                this.logService.appendSystemLog(
                    code === 0 || signal === "SIGTERM" ? "system" : "error",
                    `Proses bot berhenti (code: ${code ?? "null"}, signal: ${signal ?? "none"}).`,
                );
                this.emitStatus();
            });

            child.on("error", (err) => {
                this.logService.appendSystemLog(
                    "error",
                    `Gagal menjalankan proses bot: ${err.message}`,
                );
                this.emitStatus();
            });

            this.logService.appendSystemLog(
                "system",
                `Bot dijalankan melalui dashboard (PID ${child.pid}).`,
            );

            await new Promise((resolve) => setTimeout(resolve, 400));
            return {
                alreadyRunning: false,
                status: this.getStatus(),
            };
        } finally {
            this.transitioning = false;
            this.emitStatus();
        }
    }

    async stop() {
        if (this.transitioning) {
            throw new Error("Proses bot sedang dalam masa transisi, tunggu sebentar.");
        }

        const pid = this.getActivePid();
        if (!pid || !isPidAlive(pid)) {
            this.child = null;
            this.externalPid = null;
            if (fs.existsSync(PID_FILE)) {
                fs.unlinkSync(PID_FILE);
            }
            return {
                alreadyStopped: true,
                status: this.getStatus(),
            };
        }

        this.transitioning = true;
        this.emitStatus();

        try {
            this.logService.appendSystemLog(
                "system",
                `Menghentikan proses bot (PID ${pid})...`,
            );

            try {
                process.kill(pid, "SIGTERM");
            } catch {
                // Proses mungkin sudah berhenti
            }

            const deadline = Date.now() + 3500;
            while (Date.now() < deadline && isPidAlive(pid)) {
                await new Promise((resolve) => setTimeout(resolve, 150));
            }

            if (isPidAlive(pid)) {
                try {
                    process.kill(pid, "SIGKILL");
                    await new Promise((resolve) => setTimeout(resolve, 200));
                } catch {
                    // Abaikan jika proses sudah mati
                }
            }

            this.child = null;
            this.externalPid = null;
            if (fs.existsSync(PID_FILE)) {
                fs.unlinkSync(PID_FILE);
            }

            return {
                alreadyStopped: false,
                status: this.getStatus(),
            };
        } finally {
            this.transitioning = false;
            this.emitStatus();
        }
    }

    async restart() {
        await this.stop();
        await new Promise((resolve) => setTimeout(resolve, 350));
        return this.start();
    }

    async waLogin() {
        if (fs.existsSync(SESSION_CREDS)) {
            throw new Error("Session WhatsApp sudah tersedia. Gunakan Relogin untuk login ulang.");
        }
        if (this.isRunning()) {
            throw new Error("Bot sedang berjalan. Hentikan bot terlebih dahulu sebelum login.");
        }
        this.logService.appendSystemLog("system", "Memulai autentikasi WhatsApp baru...");
        return this.start();
    }

    async waLogout() {
        if (this.isRunning()) {
            await this.stop();
        }
        if (fs.existsSync(SESSION_DIR)) {
            fs.rmSync(SESSION_DIR, { recursive: true, force: true });
        }
        const prev = this.refreshBotState();
        writeJsonFile(STATE_FILE, {
            ...prev,
            connection: "disconnected",
            waUser: null,
            pairingCode: null,
            qrAvailable: false,
            qrText: null,
            updatedAt: new Date().toISOString(),
        });
        this.logService.appendSystemLog("system", "Logout WhatsApp berhasil. Folder session telah dihapus.");
        this.emitStatus();
        return { message: "Logout WhatsApp berhasil.", status: this.getStatus() };
    }

    async waRelogin() {
        await this.waLogout();
        await new Promise((resolve) => setTimeout(resolve, 350));
        this.logService.appendSystemLog("system", "Memulai proses relogin WhatsApp...");
        return this.start();
    }

    updateVersion({ version, notes }) {
        const cleanVer = String(version || "").trim();
        const cleanNotes = String(notes || "").trim();

        if (!cleanVer || !/^[A-Za-z0-9._-]+$/.test(cleanVer)) {
            throw new Error("Format versi tidak valid (contoh: 0.3.1).");
        }
        if (!cleanNotes) {
            throw new Error("Catatan perubahan tidak boleh kosong.");
        }

        const pkg = JSON.parse(fs.readFileSync(PKG_FILE, "utf8"));
        pkg.version = cleanVer;
        fs.writeFileSync(PKG_FILE, JSON.stringify(pkg, null, 4) + "\n", "utf8");

        const today = formatChangelogDate();
        const block = `\n# ${today}\n## Ver. ${cleanVer}\n${cleanNotes}\n`;
        fs.appendFileSync(CHANGELOG_FILE, block, "utf8");

        this.logService.appendSystemLog(
            "system",
            `Versi diperbarui ke v${cleanVer} (${today}).`,
        );
        this.emitStatus();

        return {
            version: cleanVer,
            date: today,
            status: this.getStatus(),
        };
    }
}

module.exports = {
    BotManager,
};
