import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownIcon, CopyIcon, PauseIcon, PlayIcon, SearchIcon, TrashIcon } from "./Icons.jsx";

const LEVELS = ["all", "info", "warn", "error", "system"];
const SOURCE_LABELS = {
    events: "Live Log (Terstruktur)",
    all: "General Log (log.log)",
    raw: "Raw Log (raw.log)",
    error: "Error Log (error.log)",
    warn: "Warn Log (warn.log)",
    info: "Info Log (info.log)",
};

function formatTime(iso) {
    if (!iso) return "--:--:--";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "--:--:--";
    return d.toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    });
}

export default function LogViewer({
    logs,
    source,
    setSource,
    streamState,
    paused,
    onTogglePause,
    onClearView,
    compact = false,
}) {
    const [levelFilter, setLevelFilter] = useState("all");
    const [search, setSearch] = useState("");
    const [autoScroll, setAutoScroll] = useState(true);
    const [copied, setCopied] = useState(false);

    const viewportRef = useRef(null);

    const filteredLogs = useMemo(() => {
        const q = search.trim().toLowerCase();
        return logs.filter((entry) => {
            if (levelFilter !== "all" && entry.level !== levelFilter) {
                return false;
            }
            if (q) {
                const msgMatch = entry.message?.toLowerCase().includes(q);
                const srcMatch = entry.source?.toLowerCase().includes(q);
                if (!msgMatch && !srcMatch) return false;
            }
            return true;
        });
    }, [logs, levelFilter, search]);

    const handleScroll = () => {
        const el = viewportRef.current;
        if (!el) return;
        const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
        setAutoScroll(distanceFromBottom <= 28);
    };

    useEffect(() => {
        const el = viewportRef.current;
        if (!el || !autoScroll || paused) return;
        el.scrollTop = el.scrollHeight;
    }, [filteredLogs, autoScroll, paused]);

    const jumpToLatest = () => {
        const el = viewportRef.current;
        if (!el) return;
        el.scrollTop = el.scrollHeight;
        setAutoScroll(true);
    };

    const handleCopyLogs = async () => {
        if (filteredLogs.length === 0 || !navigator.clipboard) return;
        const text = filteredLogs
            .map((e) => `[${formatTime(e.ts)}] [${e.level.toUpperCase()}] [${e.source}] ${e.message}`)
            .join("\n");
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        } catch {
            // Abaikan jika clipboard diblokir browser
        }
    };

    const streamLabel =
        source !== "events"
            ? "Static"
            : streamState === "connected"
              ? "Connected"
              : streamState === "reconnecting"
                ? "Reconnecting"
                : "Disconnected";

    return (
        <section className="glass-panel log-panel" aria-label="Log Management">
            <div className="log-toolbar">
                <div className="log-toolbar-left">
                    <select
                        aria-label="Sumber Log"
                        className="glass-select"
                        value={source}
                        onChange={(e) => setSource(e.target.value)}
                    >
                        {Object.entries(SOURCE_LABELS).map(([id, label]) => (
                            <option key={id} value={id}>
                                {label}
                            </option>
                        ))}
                    </select>

                    <div className="level-tabs" role="tablist" aria-label="Filter Level Log">
                        {LEVELS.map((lvl) => (
                            <button
                                key={lvl}
                                type="button"
                                role="tab"
                                aria-selected={levelFilter === lvl}
                                className={`level-tab ${levelFilter === lvl ? "active" : ""}`}
                                onClick={() => setLevelFilter(lvl)}
                            >
                                {lvl.toUpperCase()}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="log-toolbar-right">
                    <div className="search-wrap">
                        <SearchIcon />
                        <input
                            type="search"
                            className="glass-input"
                            placeholder="Cari log..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>

                    <span className={`stream-badge ${source === "events" ? streamState : ""}`}>
                        {streamLabel}
                    </span>

                    {source === "events" && (
                        <button type="button" className="icon-btn" onClick={onTogglePause}>
                            {paused ? <PlayIcon /> : <PauseIcon />}
                            <span>{paused ? "Resume" : "Pause"}</span>
                        </button>
                    )}

                    <button
                        type="button"
                        className="icon-btn"
                        onClick={handleCopyLogs}
                        disabled={filteredLogs.length === 0}
                    >
                        <CopyIcon />
                        <span>{copied ? "Copied" : "Copy"}</span>
                    </button>

                    <button
                        type="button"
                        className="icon-btn"
                        onClick={onClearView}
                        title="Bersihkan tampilan log tanpa menghapus file di disk"
                    >
                        <TrashIcon />
                        <span>Clear</span>
                    </button>
                </div>
            </div>

            <div className={`log-viewport-wrap ${compact ? "compact" : ""}`}>
                <div ref={viewportRef} className="log-viewport" onScroll={handleScroll}>
                    {filteredLogs.length === 0 ? (
                        <div className="log-empty">
                            Belum ada catatan log yang cocok dengan filter saat ini.
                        </div>
                    ) : (
                        filteredLogs.map((entry) => (
                            <div key={entry.id} className="log-row">
                                <span className="log-ts">{formatTime(entry.ts)}</span>
                                <span className={`log-lvl ${entry.level}`}>{entry.level}</span>
                                <span className="log-src" title={entry.source}>
                                    {entry.source}
                                </span>
                                <span className="log-msg">{entry.message}</span>
                            </div>
                        ))
                    )}
                </div>

                {!autoScroll && filteredLogs.length > 0 && (
                    <button type="button" className="jump-latest-btn" onClick={jumpToLatest}>
                        <ArrowDownIcon />
                        <span>Ke Log Terbaru</span>
                    </button>
                )}
            </div>

            <div className="log-footer">
                <span>
                    Menampilkan {filteredLogs.length} dari {logs.length} baris di buffer
                </span>
                <span>
                    {paused
                        ? "Stream dijeda sementara"
                        : autoScroll
                          ? "Auto-scroll aktif"
                          : "Auto-scroll dijeda (membaca histori)"}
                </span>
            </div>
        </section>
    );
}
