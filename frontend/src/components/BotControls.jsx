import React from "react";
import { PlayIcon, StopIcon, RestartIcon } from "./Icons.jsx";

export default function BotControls({
    status,
    actionLoading,
    actionError,
    onStart,
    onStop,
    onRestart,
}) {
    const proc = status?.process || {};
    const wa = status?.whatsapp || {};
    const isRunning = Boolean(proc.running);
    const busy = actionLoading || Boolean(proc.transitioning);

    return (
        <section className="glass-panel panel-section" aria-label="Kontrol Bot">
            <div className="section-head">
                <h2 className="section-title">Kontrol Proses Bot</h2>
                <span className={`status-pill ${isRunning ? "connected" : "disconnected"}`}>
                    <span className="dot" />
                    {isRunning ? "Running" : "Stopped"}
                </span>
            </div>

            <div className="controls-body">
                <div className="process-summary">
                    <div className="process-meta">
                        <strong>{isRunning ? "Proses Bot Berjalan" : "Proses Bot Tidak Aktif"}</strong>
                        <span>
                            {isRunning
                                ? `PID: ${proc.pid} · ${proc.managed ? "Managed by Dashboard" : "Attached External"}`
                                : "Siap dijalankan melalui kontrol di bawah"}
                        </span>
                    </div>
                </div>

                {wa.pairingCode && (
                    <div className="pairing-banner">
                        <span>Kode Pairing WhatsApp</span>
                        <span className="pairing-code">{wa.pairingCode}</span>
                    </div>
                )}

                <div className="control-actions">
                    <button
                        type="button"
                        className="ctrl-btn primary"
                        disabled={busy || isRunning}
                        onClick={onStart}
                    >
                        <PlayIcon />
                        <span>Start</span>
                    </button>

                    <button
                        type="button"
                        className="ctrl-btn danger"
                        disabled={busy || !isRunning}
                        onClick={onStop}
                    >
                        <StopIcon />
                        <span>Stop</span>
                    </button>

                    <button
                        type="button"
                        className="ctrl-btn"
                        disabled={busy}
                        onClick={onRestart}
                    >
                        <RestartIcon />
                        <span>Restart</span>
                    </button>
                </div>

                {actionError && <p className="action-feedback">{actionError}</p>}
            </div>
        </section>
    );
}
