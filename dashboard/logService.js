const fs = require("fs");
const path = require("path");
const { EventEmitter } = require("events");
const {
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
} = require("../lib/logger");

const SOURCE_FILES = {
    events: EVENTS_LOG,
    all: ALL_LOG,
    log: ALL_LOG,
    info: INFO_LOG,
    warn: WARN_LOG,
    error: ERROR_LOG,
    raw: RAW_LOG,
};

const ERROR_PATTERN = /(error|err:|fatal|exception|failed|gagal|terputus|enoent|typeerror|referenceerror|syntaxerror|✗)/i;
const WARN_PATTERN = /(warn|warning|tips:|deprecated|peringatan)/i;

function parsePlainLogLine(rawLine, index, fallbackSource = "raw") {
    const clean = stripAnsi(rawLine).trimEnd();
    if (!clean.trim()) return null;

    let ts = null;
    let level = "info";
    let source = fallbackSource;
    let message = clean;

    const structuredMatch = clean.match(
        /^\[(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})\]\s*(?:\[(INFO|WARN|ERROR|SYSTEM)\]\s*)?(?:\[([^\]]+)\]\s*)?(.*)$/i,
    );

    if (structuredMatch) {
        const [, dateStr, lvl, src, rest] = structuredMatch;
        const parsedDate = new Date(dateStr.replace(" ", "T"));
        if (!Number.isNaN(parsedDate.getTime())) {
            ts = parsedDate.toISOString();
        }
        if (lvl) level = lvl.toLowerCase();
        if (src) source = src;
        message = rest || clean;
    }

    if (level === "info") {
        if (ERROR_PATTERN.test(message)) level = "error";
        else if (WARN_PATTERN.test(message)) level = "warn";
    }

    return {
        id: index + 1,
        ts: ts || new Date().toISOString(),
        level,
        source,
        message,
    };
}

class LogService extends EventEmitter {
    constructor() {
        super();
        this.setMaxListeners(100);
        initLogger();
        this.lastOffset = 0;
        this.partialLine = "";
        this.watcher = null;
        this.statTimer = null;
        this.reading = false;
        this.pendingRead = false;
        this.lastEmittedId = 0;
    }

    start() {
        this.syncLegacyLogsIfNeeded();
        try {
            const stat = fs.statSync(EVENTS_LOG);
            this.lastOffset = stat.size;
            const existing = this.getLogs({ source: "events", limit: 50 });
            for (const item of existing) {
                if (typeof item.id === "number" && item.id > this.lastEmittedId) {
                    this.lastEmittedId = item.id;
                }
            }
        } catch {
            this.lastOffset = 0;
        }

        if (!this.watcher) {
            try {
                this.watcher = fs.watch(EVENTS_LOG, () => this.readNewBytes());
                this.watcher.on("error", () => {});
            } catch {
                // Fallback stat timer akan menangani jika fs.watch tidak didukung
            }
        }

        // Safety check setiap 1000ms untuk kompatibilitas Termux/Android inotify
        if (!this.statTimer) {
            this.statTimer = setInterval(() => this.readNewBytes(), 1000);
            if (typeof this.statTimer.unref === "function") {
                this.statTimer.unref();
            }
        }
    }

    stop() {
        if (this.watcher) {
            this.watcher.close();
            this.watcher = null;
        }
        if (this.statTimer) {
            clearInterval(this.statTimer);
            this.statTimer = null;
        }
    }

    syncLegacyLogsIfNeeded() {
        try {
            const eventsStat = fs.statSync(EVENTS_LOG);
            if (eventsStat.size > 0) return;

            const legacyPath = fs.existsSync(ALL_LOG) && fs.statSync(ALL_LOG).size > 0
                ? ALL_LOG
                : fs.existsSync(RAW_LOG) && fs.statSync(RAW_LOG).size > 0
                  ? RAW_LOG
                  : null;

            if (!legacyPath) return;

            const content = fs.readFileSync(legacyPath, "utf8");
            const lines = content.split(/\r?\n/);
            for (const line of lines) {
                const parsed = parsePlainLogLine(
                    line,
                    0,
                    path.basename(legacyPath, ".log"),
                );
                if (parsed) {
                    writeLogEntry(parsed.level, parsed.source, parsed.message);
                }
            }
        } catch {
            // Abaikan jika gagal sinkronisasi awal
        }
    }

    readNewBytes() {
        if (this.reading) {
            this.pendingRead = true;
            return;
        }
        this.reading = true;

        try {
            if (!fs.existsSync(EVENTS_LOG)) return;
            const stat = fs.statSync(EVENTS_LOG);

            if (stat.size < this.lastOffset) {
                this.lastOffset = 0;
                this.partialLine = "";
            }

            if (stat.size === this.lastOffset) return;

            const bytesToRead = stat.size - this.lastOffset;
            const fd = fs.openSync(EVENTS_LOG, "r");
            try {
                const buf = Buffer.allocUnsafe(bytesToRead);
                const bytesRead = fs.readSync(fd, buf, 0, bytesToRead, this.lastOffset);
                this.lastOffset += bytesRead;

                const chunk = this.partialLine + buf.subarray(0, bytesRead).toString("utf8");
                const lines = chunk.split("\n");
                this.partialLine = lines.pop() || "";

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed) continue;
                    try {
                        const entry = JSON.parse(trimmed);
                        if (typeof entry.id !== "number" || entry.id <= this.lastEmittedId) {
                            entry.id = Math.max(this.lastEmittedId + 1, Date.now() * 1000);
                        }
                        this.lastEmittedId = entry.id;
                        this.emit("entry", entry);
                    } catch {
                        // Abaikan baris JSON tidak valid
                    }
                }
            } finally {
                fs.closeSync(fd);
            }
        } catch {
            // Abaikan error baca sementara
        } finally {
            this.reading = false;
            if (this.pendingRead) {
                this.pendingRead = false;
                setImmediate(() => this.readNewBytes());
            }
        }
    }

    appendSystemLog(level, message) {
        const entry = writeLogEntry(level, "dashboard", message);
        this.readNewBytes();
        return entry;
    }

    appendRawLine(line) {
        try {
            fs.appendFileSync(RAW_LOG, line + "\n", "utf8");
        } catch {
            // Abaikan error penulisan raw.log
        }
    }

    getLogs({ source = "events", level = "all", search = "", limit = 300, afterId = null } = {}) {
        const safeLimit = Math.min(Math.max(Number(limit) || 300, 1), 2000);
        const targetSource = SOURCE_FILES[source] ? source : "events";
        const filePath = SOURCE_FILES[targetSource];

        if (!fs.existsSync(filePath)) return [];

        let entries = [];
        try {
            const rawContent = fs.readFileSync(filePath, "utf8");
            const lines = rawContent.split(/\r?\n/);

            if (targetSource === "events") {
                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed) continue;
                    try {
                        entries.push(JSON.parse(trimmed));
                    } catch {
                        // Lewati baris korup
                    }
                }
            } else {
                entries = lines
                    .map((line, idx) => parsePlainLogLine(line, idx, targetSource))
                    .filter(Boolean);
            }
        } catch {
            return [];
        }

        if (afterId !== null && afterId !== undefined && Number.isFinite(Number(afterId))) {
            const minId = Number(afterId);
            entries = entries.filter((e) => Number(e.id) > minId);
        }

        if (level && level !== "all") {
            const targetLevel = level.toLowerCase();
            entries = entries.filter((e) => e.level === targetLevel);
        }

        if (search && search.trim()) {
            const q = search.trim().toLowerCase();
            entries = entries.filter(
                (e) =>
                    e.message.toLowerCase().includes(q) ||
                    (e.source && e.source.toLowerCase().includes(q)),
            );
        }

        return entries.slice(-safeLimit);
    }

    getAvailableSources() {
        return Object.entries(SOURCE_FILES).map(([key, filePath]) => {
            let size = 0;
            try {
                size = fs.statSync(filePath).size;
            } catch {
                size = 0;
            }
            return {
                id: key,
                file: path.relative(path.join(LOG_DIR, ".."), filePath),
                size,
            };
        });
    }
}

module.exports = {
    LogService,
};
