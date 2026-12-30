const fs = require("fs");
const path = require("path");

const LOG_DIR = path.join(__dirname, "../.log");
const EVENTS_LOG = path.join(LOG_DIR, "events.jsonl");
const ALL_LOG = path.join(LOG_DIR, "log.log");
const INFO_LOG = path.join(LOG_DIR, "info.log");
const WARN_LOG = path.join(LOG_DIR, "warn.log");
const ERROR_LOG = path.join(LOG_DIR, "error.log");
const RAW_LOG = path.join(LOG_DIR, "raw.log");

const ANSI_REGEX = /\x1b\[[0-9;?]*[a-zA-Z]|\r/g;
const ERROR_PATTERN = /(error|err:|fatal|exception|failed|gagal|terputus|enoent|typeerror|referenceerror|syntaxerror|✗)/i;
const WARN_PATTERN = /(warn|warning|tips:|deprecated|peringatan)/i;

let initialized = false;
let lastIssuedId = 0;
let hookInstalled = false;
let isWriting = false;

function generateMonotonicId() {
    const nowUs = Date.now() * 1000;
    lastIssuedId = nowUs > lastIssuedId ? nowUs : lastIssuedId + 1;
    return lastIssuedId;
}

function ensureLogDir() {
    if (!fs.existsSync(LOG_DIR)) {
        fs.mkdirSync(LOG_DIR, { recursive: true });
    }
    for (const file of [EVENTS_LOG, ALL_LOG, INFO_LOG, WARN_LOG, ERROR_LOG, RAW_LOG]) {
        if (!fs.existsSync(file)) {
            fs.writeFileSync(file, "", "utf8");
        }
    }
}

function readLastSeq() {
    try {
        const stat = fs.statSync(EVENTS_LOG);
        if (stat.size === 0) return 0;

        const readSize = Math.min(stat.size, 8192);
        const fd = fs.openSync(EVENTS_LOG, "r");
        try {
            const buf = Buffer.allocUnsafe(readSize);
            fs.readSync(fd, buf, 0, readSize, stat.size - readSize);
            const lines = buf.toString("utf8").trim().split("\n");
            for (let i = lines.length - 1; i >= 0; i--) {
                const line = lines[i].trim();
                if (!line) continue;
                try {
                    const parsed = JSON.parse(line);
                    if (typeof parsed.id === "number" && Number.isFinite(parsed.id)) {
                        return parsed.id;
                    }
                } catch {
                    // Abaikan baris terakhir yang mungkin korup
                }
            }
        } finally {
            fs.closeSync(fd);
        }
    } catch {
        // File belum ada atau tidak bisa dibaca
    }
    return 0;
}

function initLogger() {
    if (initialized) return;
    ensureLogDir();
    lastIssuedId = Math.max(lastIssuedId, readLastSeq());
    initialized = true;
}

function stripAnsi(text) {
    return String(text ?? "").replace(ANSI_REGEX, "");
}

function formatArgs(args) {
    return args
        .map((arg) => {
            if (arg instanceof Error) {
                return arg.stack || arg.message || String(arg);
            }
            if (typeof arg === "string") {
                return arg;
            }
            try {
                return JSON.stringify(arg);
            } catch {
                return String(arg);
            }
        })
        .join(" ");
}

function detectLevel(defaultLevel, cleanMessage) {
    if (defaultLevel === "error" || ERROR_PATTERN.test(cleanMessage)) {
        return "error";
    }
    if (defaultLevel === "warn" || WARN_PATTERN.test(cleanMessage)) {
        return "warn";
    }
    return defaultLevel || "info";
}

function formatLocalTimestamp(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return (
        `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
        `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    );
}

function writeLogEntry(level, source, rawMessage) {
    initLogger();
    const clean = stripAnsi(rawMessage).trimEnd();
    if (!clean.trim()) return null;

    const now = new Date();
    const entry = {
        id: generateMonotonicId(),
        ts: now.toISOString(),
        level: ["info", "warn", "error", "system"].includes(level) ? level : "info",
        source: source || "bot",
        message: clean,
    };

    const formattedLine = `[${formatLocalTimestamp(now)}] [${entry.level.toUpperCase()}] [${entry.source}] ${clean}\n`;

    try {
        fs.appendFileSync(EVENTS_LOG, JSON.stringify(entry) + "\n", "utf8");
        fs.appendFileSync(ALL_LOG, formattedLine, "utf8");

        if (entry.level === "error") {
            fs.appendFileSync(ERROR_LOG, formattedLine, "utf8");
        } else if (entry.level === "warn") {
            fs.appendFileSync(WARN_LOG, formattedLine, "utf8");
        } else {
            fs.appendFileSync(INFO_LOG, formattedLine, "utf8");
        }
    } catch {
        // Jangan biarkan error penulisan log menjatuhkan proses bot
    }

    return entry;
}

function installConsoleHook(source = "bot") {
    if (hookInstalled) return;
    initLogger();
    hookInstalled = true;

    const original = {
        log: console.log.bind(console),
        info: console.info.bind(console),
        warn: console.warn.bind(console),
        error: console.error.bind(console),
    };

    const wrap = (defaultLevel, origFn) => {
        return (...args) => {
            origFn(...args);
            if (isWriting) return;
            isWriting = true;
            try {
                const rawMsg = formatArgs(args);
                const clean = stripAnsi(rawMsg);
                const level = detectLevel(defaultLevel, clean);
                writeLogEntry(level, source, clean);
            } finally {
                isWriting = false;
            }
        };
    };

    console.log = wrap("info", original.log);
    console.info = wrap("info", original.info);
    console.warn = wrap("warn", original.warn);
    console.error = wrap("error", original.error);
}

module.exports = {
    LOG_DIR,
    EVENTS_LOG,
    ALL_LOG,
    INFO_LOG,
    WARN_LOG,
    ERROR_LOG,
    RAW_LOG,
    initLogger,
    stripAnsi,
    writeLogEntry,
    installConsoleHook,
};
