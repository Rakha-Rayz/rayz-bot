import { useEffect, useRef, useState, useCallback } from "react";

const MAX_LOG_BUFFER = 1500;

export function useLiveLogs(authenticated) {
    const [logs, setLogs] = useState([]);
    const [sources, setSources] = useState([]);
    const [source, setSource] = useState("events");
    const [streamState, setStreamState] = useState("disconnected");
    const [paused, setPaused] = useState(false);

    const seenIdsRef = useRef(new Set());
    const lastIdRef = useRef(0);
    const pausedRef = useRef(false);
    const pendingQueueRef = useRef([]);

    pausedRef.current = paused;

    const appendEntries = useCallback((entries) => {
        if (!Array.isArray(entries) || entries.length === 0) return;

        const fresh = [];
        for (const item of entries) {
            if (!item || typeof item.id !== "number") continue;
            if (seenIdsRef.current.has(item.id)) continue;
            seenIdsRef.current.add(item.id);
            if (item.id > lastIdRef.current) {
                lastIdRef.current = item.id;
            }
            fresh.push(item);
        }

        if (fresh.length === 0) return;

        if (pausedRef.current) {
            pendingQueueRef.current.push(...fresh);
            if (pendingQueueRef.current.length > MAX_LOG_BUFFER) {
                pendingQueueRef.current = pendingQueueRef.current.slice(-MAX_LOG_BUFFER);
            }
            return;
        }

        setLogs((prev) => {
            const merged = [...prev, ...fresh];
            if (merged.length > MAX_LOG_BUFFER) {
                const trimmed = merged.slice(-MAX_LOG_BUFFER);
                seenIdsRef.current = new Set(trimmed.map((e) => e.id));
                return trimmed;
            }
            return merged;
        });
    }, []);

    const togglePause = useCallback(() => {
        setPaused((prev) => {
            const next = !prev;
            if (!next && pendingQueueRef.current.length > 0) {
                const queued = pendingQueueRef.current.splice(0);
                setLogs((cur) => {
                    const merged = [...cur, ...queued];
                    if (merged.length > MAX_LOG_BUFFER) {
                        const trimmed = merged.slice(-MAX_LOG_BUFFER);
                        seenIdsRef.current = new Set(trimmed.map((e) => e.id));
                        return trimmed;
                    }
                    return merged;
                });
            }
            return next;
        });
    }, []);

    useEffect(() => {
        if (!authenticated) {
            setLogs([]);
            setStreamState("disconnected");
            return undefined;
        }

        let cancelled = false;
        seenIdsRef.current.clear();
        pendingQueueRef.current = [];
        lastIdRef.current = 0;
        setLogs([]);

        fetch(`/api/logs?source=${encodeURIComponent(source)}&limit=400`)
            .then((res) => res.json())
            .then((data) => {
                if (cancelled) return;
                if (Array.isArray(data.sources)) {
                    setSources(data.sources);
                }
                if (Array.isArray(data.logs)) {
                    appendEntries(data.logs);
                }
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [authenticated, source, appendEntries]);

    useEffect(() => {
        if (!authenticated || source !== "events") {
            setStreamState("disconnected");
            return undefined;
        }

        let closed = false;
        let es = null;
        let retryTimer = null;

        const connect = () => {
            if (closed) return;
            setStreamState("reconnecting");
            const afterParam = lastIdRef.current > 0 ? `?afterId=${lastIdRef.current}` : "";
            es = new EventSource(`/api/logs/stream${afterParam}`);

            es.addEventListener("ready", () => {
                setStreamState("connected");
            });

            es.addEventListener("log", (event) => {
                try {
                    const entry = JSON.parse(event.data);
                    appendEntries([entry]);
                } catch {
                    // Abaikan payload korup
                }
            });

            es.onerror = () => {
                setStreamState("reconnecting");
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
            setStreamState("disconnected");
        };
    }, [authenticated, source, appendEntries]);

    const clearView = useCallback(() => {
        pendingQueueRef.current = [];
        setLogs([]);
    }, []);

    return {
        logs,
        sources,
        source,
        setSource,
        streamState,
        paused,
        togglePause,
        clearView,
    };
}
