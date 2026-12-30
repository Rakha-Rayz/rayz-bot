import React from "react";
import {
    ClockIcon,
    CpuIcon,
    MemoryIcon,
    PhoneLinkIcon,
    ServerIcon,
    TerminalIcon,
} from "./Icons.jsx";

function formatDuration(totalSec) {
    const sec = Math.max(0, Number(totalSec) || 0);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export default function OverviewGrid({ status }) {
    const wa = status?.whatsapp || {};
    const proc = status?.process || {};
    const metrics = status?.metrics || {};
    const runtime = status?.runtime || {};

    const waConnected = wa.connection === "connected";
    const waAccount = wa.waUser?.phone
        ? `+${wa.waUser.phone}`
        : wa.sessionPaired
          ? "Session Tersimpan"
          : "Belum Paired";

    const waName = wa.waUser?.name || (wa.sessionPaired ? "Siap Terhubung" : "Menunggu Login");
    const envLabel = runtime.isTermux
        ? `Termux (${runtime.arch || "arm64"})`
        : `${runtime.platform || "linux"} (${runtime.arch || "x64"})`;

    const memText = runtime.memory
        ? `${runtime.memory.freeMb}/${runtime.memory.totalMb} MB Free`
        : "-";

    return (
        <section className="glass-panel panel-section" aria-label="Ringkasan Sistem">
            <div className="section-head">
                <h2 className="section-title">Overview &amp; Runtime</h2>
                <span className="version-tag">{envLabel}</span>
            </div>

            <div className="metrics-grid">
                <div className={`metric-item ${waConnected ? "tone-emerald" : ""}`}>
                    <div className="metric-head">
                        <span className="metric-label">Koneksi WhatsApp</span>
                        <span className={`metric-icon ${waConnected ? "emerald" : "sky"}`}>
                            <PhoneLinkIcon />
                        </span>
                    </div>
                    <span className="metric-value">{waAccount}</span>
                    <span className="metric-sub">{waName}</span>
                </div>

                <div className={`metric-item ${proc.running ? "tone-sky" : ""}`}>
                    <div className="metric-head">
                        <span className="metric-label">Uptime Bot</span>
                        <span className={`metric-icon ${proc.running ? "emerald" : "muted"}`}>
                            <ClockIcon />
                        </span>
                    </div>
                    <span className="metric-value mono">
                        {proc.running ? formatDuration(proc.uptimeSec) : "00:00:00"}
                    </span>
                    <span className="metric-sub">
                        {proc.running ? "Proses Aktif" : "Bot Berhenti"}
                    </span>
                </div>

                <div className="metric-item">
                    <div className="metric-head">
                        <span className="metric-label">Total Command</span>
                        <span className="metric-icon indigo">
                            <TerminalIcon />
                        </span>
                    </div>
                    <span className="metric-value mono">{metrics.totalCommands ?? 0}</span>
                    <span className="metric-sub">
                        {metrics.lastCommandAt
                            ? `Terakhir ${new Date(metrics.lastCommandAt).toLocaleTimeString("id-ID")}`
                            : "Belum ada aktivitas"}
                    </span>
                </div>

                <div className="metric-item">
                    <div className="metric-head">
                        <span className="metric-label">Node.js Runtime</span>
                        <span className="metric-icon sky">
                            <CpuIcon />
                        </span>
                    </div>
                    <span className="metric-value mono">{runtime.nodeVersion || "-"}</span>
                    <span className="metric-sub">{runtime.cpuCount || 1} Core CPU</span>
                </div>

                <div className="metric-item">
                    <div className="metric-head">
                        <span className="metric-label">Status Server</span>
                        <span className="metric-icon emerald">
                            <ServerIcon />
                        </span>
                    </div>
                    <span className="metric-value">Online (127.0.0.1)</span>
                    <span className="metric-sub">
                        Uptime {formatDuration(runtime.serverUptimeSec)}
                    </span>
                </div>

                <div className="metric-item">
                    <div className="metric-head">
                        <span className="metric-label">Memori Dashboard</span>
                        <span className="metric-icon amber">
                            <MemoryIcon />
                        </span>
                    </div>
                    <span className="metric-value mono">
                        {runtime.memory ? `${runtime.memory.rssMb} MB` : "-"}
                    </span>
                    <span className="metric-sub">{memText}</span>
                </div>
            </div>
        </section>
    );
}
