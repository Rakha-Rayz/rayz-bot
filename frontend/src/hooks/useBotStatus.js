import { useEffect, useState, useCallback } from "react";

export function useBotStatus(authenticated) {
    const [status, setStatus] = useState(null);
    const [streamConnected, setStreamConnected] = useState(false);
    const [actionLoading, setActionLoading] = useState(false);
    const [actionError, setActionError] = useState("");
    const [actionSuccess, setActionSuccess] = useState("");

    useEffect(() => {
        if (!authenticated) {
            setStatus(null);
            setStreamConnected(false);
            return undefined;
        }

        let es = null;
        let closed = false;
        let retryTimer = null;

        const connect = () => {
            if (closed) return;
            es = new EventSource("/api/status/stream");

            es.onopen = () => {
                setStreamConnected(true);
            };

            es.addEventListener("status", (event) => {
                try {
                    const data = JSON.parse(event.data);
                    setStatus(data);
                    setStreamConnected(true);
                } catch {
                    // Abaikan payload tidak valid
                }
            });

            es.onerror = () => {
                setStreamConnected(false);
                if (es) {
                    es.close();
                    es = null;
                }
                if (!closed) {
                    retryTimer = setTimeout(connect, 2000);
                }
            };
        };

        connect();

        return () => {
            closed = true;
            if (retryTimer) clearTimeout(retryTimer);
            if (es) es.close();
        };
    }, [authenticated]);

    const runAction = useCallback(async (endpoint, body = null, successMsg = "") => {
        setActionLoading(true);
        setActionError("");
        setActionSuccess("");
        try {
            const options = { method: "POST" };
            if (body) {
                options.headers = { "Content-Type": "application/json" };
                options.body = JSON.stringify(body);
            }
            const res = await fetch(endpoint, options);
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Gagal menjalankan aksi.");
            }
            if (data.status) {
                setStatus(data.status);
            }
            if (successMsg || data.message) {
                setActionSuccess(successMsg || data.message);
            }
            return data;
        } catch (err) {
            setActionError(err.message || "Terjadi kesalahan koneksi.");
            return null;
        } finally {
            setActionLoading(false);
        }
    }, []);

    return {
        status,
        streamConnected,
        actionLoading,
        actionError,
        actionSuccess,
        clearMessages: () => {
            setActionError("");
            setActionSuccess("");
        },
        startBot: () => runAction("/api/bot/start", null, "Bot berhasil dijalankan."),
        stopBot: () => runAction("/api/bot/stop", null, "Bot berhasil dihentikan."),
        restartBot: () => runAction("/api/bot/restart", null, "Bot berhasil di-restart."),
        waLogin: () => runAction("/api/wa/login", null, "Autentikasi WhatsApp dimulai."),
        waLogout: () => runAction("/api/wa/logout", null, "Session WhatsApp berhasil dihapus."),
        waRelogin: () => runAction("/api/wa/relogin", null, "Relogin WhatsApp dimulai."),
        updateVersion: (payload) =>
            runAction("/api/bot/update", payload, `Berhasil update ke v${payload.version}.`),
    };
}
