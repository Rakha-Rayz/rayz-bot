import React, { useEffect, useState } from "react";

export default function SettingsPage() {
    const [form, setForm] = useState({
        botName: "",
        author: "",
        botNumber: "",
        prefix: "",
        owner: "",
        admin: "",
        usePairingCode: true,
        pairingCode: "",
    });
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const [newKey, setNewKey] = useState("");
    const [keyMsg, setKeyMsg] = useState("");
    const [keyErr, setKeyErr] = useState("");

    useEffect(() => {
        setLoading(true);
        fetch("/api/config")
            .then((res) => res.json())
            .then((data) => {
                if (!data.config) throw new Error(data.error || "Gagal memuat konfigurasi.");
                const c = data.config;
                setForm({
                    botName: c.botName || "",
                    author: c.author || "",
                    botNumber: c.botNumber || "",
                    prefix: (c.prefix || []).join(", "),
                    owner: (c.owner || []).join(", "),
                    admin: (c.admin || []).join(", "),
                    usePairingCode: Boolean(c.usePairingCode),
                    pairingCode: c.pairingCode || "",
                });
            })
            .catch((err) => setError(err.message))
            .finally(() => setLoading(false));
    }, []);

    const handleConfigSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);
        setError("");
        setMessage("");
        try {
            const res = await fetch("/api/config", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...form,
                    pairingCode: form.pairingCode.trim() ? form.pairingCode.trim() : null,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Gagal menyimpan konfigurasi.");
            setMessage("Konfigurasi setting.js tersimpan. Restart bot agar perubahan aktif.");
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    const handleKeySubmit = async (e) => {
        e.preventDefault();
        setKeyMsg("");
        setKeyErr("");
        try {
            const res = await fetch("/api/auth/key", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ newKey }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Gagal memperbarui kunci akses.");
            setKeyMsg(data.message);
            setNewKey("");
        } catch (err) {
            setKeyErr(err.message);
        }
    };

    return (
        <div className="two-col-grid">
            <form className="glass-panel panel-section" onSubmit={handleConfigSubmit}>
                <div className="section-head">
                    <h2 className="section-title">Konfigurasi Bot (setting.js)</h2>
                </div>

                {loading ? (
                    <p className="metric-sub">Memuat konfigurasi...</p>
                ) : (
                    <div className="form-grid">
                        <div className="form-field">
                            <label htmlFor="cfg-botName">Nama Bot</label>
                            <input
                                id="cfg-botName"
                                className="glass-input"
                                value={form.botName}
                                onChange={(e) => setForm({ ...form, botName: e.target.value })}
                            />
                        </div>

                        <div className="form-field">
                            <label htmlFor="cfg-author">Author</label>
                            <input
                                id="cfg-author"
                                className="glass-input"
                                value={form.author}
                                onChange={(e) => setForm({ ...form, author: e.target.value })}
                            />
                        </div>

                        <div className="form-field">
                            <label htmlFor="cfg-botNumber">Nomor Bot (628xxx)</label>
                            <input
                                id="cfg-botNumber"
                                className="glass-input"
                                value={form.botNumber}
                                onChange={(e) => setForm({ ...form, botNumber: e.target.value })}
                            />
                        </div>

                        <div className="form-field">
                            <label htmlFor="cfg-prefix">Prefix (pisah koma)</label>
                            <input
                                id="cfg-prefix"
                                className="glass-input"
                                value={form.prefix}
                                onChange={(e) => setForm({ ...form, prefix: e.target.value })}
                            />
                        </div>

                        <div className="form-field full">
                            <label htmlFor="cfg-owner">Owner (pisah koma)</label>
                            <input
                                id="cfg-owner"
                                className="glass-input"
                                value={form.owner}
                                onChange={(e) => setForm({ ...form, owner: e.target.value })}
                            />
                        </div>

                        <div className="form-field full">
                            <label htmlFor="cfg-admin">Admin (pisah koma)</label>
                            <input
                                id="cfg-admin"
                                className="glass-input"
                                value={form.admin}
                                onChange={(e) => setForm({ ...form, admin: e.target.value })}
                            />
                        </div>

                        <div className="form-field">
                            <label htmlFor="cfg-pairingCode">Custom Pairing Code (8 char)</label>
                            <input
                                id="cfg-pairingCode"
                                className="glass-input"
                                maxLength={8}
                                value={form.pairingCode}
                                onChange={(e) => setForm({ ...form, pairingCode: e.target.value })}
                            />
                        </div>

                        <div className="form-field" style={{ justifyContent: "flex-end" }}>
                            <label className="checkbox-row">
                                <input
                                    type="checkbox"
                                    checked={form.usePairingCode}
                                    onChange={(e) => setForm({ ...form, usePairingCode: e.target.checked })}
                                />
                                <span>Gunakan Pairing Code</span>
                            </label>
                        </div>
                    </div>
                )}

                {error && <p className="action-feedback">{error}</p>}
                {message && <p className="action-success">{message}</p>}

                <div>
                    <button type="submit" className="ctrl-btn primary" disabled={loading || saving}>
                        {saving ? "Menyimpan..." : "Simpan Konfigurasi"}
                    </button>
                </div>
            </form>


        </div>
    );
}
