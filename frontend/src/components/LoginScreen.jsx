import React, { useState } from "react";
import { BrandIcon, LockIcon } from "./Icons.jsx";

export default function LoginScreen({ onSuccess }) {
    const [accessKey, setAccessKey] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError("");
        try {
            const res = await fetch("/api/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ accessKey }),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Gagal masuk ke dashboard.");
            }
            onSuccess();
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-shell">
            <form className="glass-panel login-card" onSubmit={handleSubmit}>
                <div className="brand">
                    <div className="brand-mark">
                        <BrandIcon />
                    </div>
                    <div className="brand-title">
                        <h1>Rayz Bot</h1>
                        <span className="version-tag">Localhost</span>
                    </div>
                </div>

                <p className="metric-sub" style={{ whiteSpace: "normal" }}>
                    Masukkan kunci akses dashboard yang ditampilkan di terminal saat server pertama kali dijalankan.
                </p>

                <div className="form-field">
                    <label htmlFor="dashboard-key">Kunci Akses Dashboard</label>
                    <input
                        id="dashboard-key"
                        type="password"
                        className="glass-input"
                        placeholder="Masukkan kunci akses..."
                        value={accessKey}
                        onChange={(e) => setAccessKey(e.target.value)}
                        autoFocus
                        required
                    />
                </div>

                {error && <p className="action-feedback">{error}</p>}

                <button type="submit" className="ctrl-btn accent" disabled={loading || !accessKey.trim()}>
                    <LockIcon />
                    <span>{loading ? "Memverifikasi..." : "Masuk ke Dashboard"}</span>
                </button>
            </form>
        </div>
    );
}
