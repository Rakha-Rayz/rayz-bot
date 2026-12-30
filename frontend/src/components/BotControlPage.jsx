import React, { useState } from "react";
import BotControls from "./BotControls.jsx";

export default function BotControlPage({
    status,
    actionLoading,
    actionError,
    actionSuccess,
    onStart,
    onStop,
    onRestart,
    onWaLogin,
    onWaLogout,
    onWaRelogin,
    onUpdateVersion,
}) {
    const [newVersion, setNewVersion] = useState("");
    const [notes, setNotes] = useState("");
    const wa = status?.whatsapp || {};
    const busy = actionLoading || Boolean(status?.process?.transitioning);

    const handleUpdateSubmit = async (e) => {
        e.preventDefault();
        const res = await onUpdateVersion({ version: newVersion, notes });
        if (res) {
            setNewVersion("");
            setNotes("");
        }
    };

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="two-col-grid">
                <BotControls
                    status={status}
                    actionLoading={actionLoading}
                    actionError={actionError}
                    onStart={onStart}
                    onStop={onStop}
                    onRestart={onRestart}
                />

                <section className="glass-panel panel-section" aria-label="Autentikasi WhatsApp">
                    <div className="section-head">
                        <h2 className="section-title">WhatsApp Session</h2>
                        <span className={`status-pill ${wa.sessionPaired ? "connected" : "disconnected"}`}>
                            <span className="dot" />
                            {wa.sessionPaired ? "Paired" : "Not Paired"}
                        </span>
                    </div>

                    <div className="process-summary">
                        <div className="process-meta">
                            <strong>{wa.waUser?.phone ? `+${wa.waUser.phone}` : wa.sessionPaired ? "Session Tersimpan" : "Belum Ada Session"}</strong>
                            <span>
                                {wa.connection === "connected"
                                    ? `Terhubung sebagai ${wa.waUser?.name || "Rayz"}`
                                    : "Gunakan Login untuk pairing baru atau Relogin untuk mengganti nomor"}
                            </span>
                        </div>
                    </div>

                    {wa.qrText && (
                        <div className="metric-item">
                            <span className="metric-label">QR Payload (Scan via WhatsApp / Terminal)</span>
                            <span className="metric-sub mono" style={{ whiteSpace: "normal", wordBreak: "break-all" }}>
                                {wa.qrText}
                            </span>
                        </div>
                    )}

                    <div className="control-actions">
                        <button
                            type="button"
                            className="ctrl-btn primary"
                            disabled={busy || wa.sessionPaired}
                            onClick={onWaLogin}
                        >
                            Login
                        </button>
                        <button
                            type="button"
                            className="ctrl-btn accent"
                            disabled={busy || !wa.sessionPaired}
                            onClick={onWaRelogin}
                        >
                            Relogin
                        </button>
                        <button
                            type="button"
                            className="ctrl-btn danger"
                            disabled={busy || !wa.sessionPaired}
                            onClick={onWaLogout}
                        >
                            Logout
                        </button>
                    </div>
                </section>
            </div>

            <section className="glass-panel panel-section" aria-label="Update Versi & Changelog">
                <div className="section-head">
                    <h2 className="section-title">Update Versi & Changelog</h2>
                    <span className="version-tag">Saat ini: v{status?.version || "0.3.0"}</span>
                </div>

                <form onSubmit={handleUpdateSubmit} className="form-grid">
                    <div className="form-field">
                        <label htmlFor="upd-ver">Versi Baru (contoh: 0.3.1)</label>
                        <input
                            id="upd-ver"
                            className="glass-input"
                            placeholder="0.3.1"
                            value={newVersion}
                            onChange={(e) => setNewVersion(e.target.value)}
                            required
                        />
                    </div>
                    <div className="form-field full">
                        <label htmlFor="upd-notes">Catatan Perubahan (changelog.md)</label>
                        <textarea
                            id="upd-notes"
                            className="glass-textarea"
                            placeholder="- Perbaikan sistem live log&#10;- Peningkatan pesan WhatsApp"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            required
                        />
                    </div>
                    <div className="form-field full" style={{ alignItems: "flex-start" }}>
                        <button
                            type="submit"
                            className="ctrl-btn accent"
                            disabled={busy || !newVersion.trim() || !notes.trim()}
                        >
                            Simpan Update & Changelog
                        </button>
                    </div>
                </form>

                {actionSuccess && <p className="action-success">{actionSuccess}</p>}
                {actionError && <p className="action-feedback">{actionError}</p>}
            </section>
        </div>
    );
}
