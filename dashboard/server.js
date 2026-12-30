const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");
const { LogService } = require("./logService");
const { BotManager } = require("./botManager");
const { AuthService } = require("./authService");
const { GitService } = require("./gitService");
const { readConfig, updateConfig } = require("./configService");

const HOST = "127.0.0.1";
const DEFAULT_PORT = Number(process.env.PORT || process.env.RAYZ_PORT || 3000);
const FRONTEND_DIST = path.join(__dirname, "../frontend/dist");
const MAX_BODY_BYTES = 64 * 1024;

const MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        ...extraHeaders,
    });
    res.end(body);
}

function readJsonBody(req) {
    return new Promise((resolve, reject) => {
        let size = 0;
        let raw = "";

        req.on("data", (chunk) => {
            size += chunk.length;
            if (size > MAX_BODY_BYTES) {
                reject(new Error("Ukuran body request melebihi batas."));
                req.destroy();
                return;
            }
            raw += chunk.toString("utf8");
        });

        req.on("end", () => {
            if (!raw.trim()) {
                resolve({});
                return;
            }
            try {
                resolve(JSON.parse(raw));
            } catch {
                reject(new Error("Format JSON tidak valid."));
            }
        });

        req.on("error", reject);
    });
}

function isLocalHostHeader(hostHeader) {
    if (!hostHeader) return true;
    const host = hostHeader.split(":")[0].toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

function serveStaticFile(reqPath, res) {
    if (!fs.existsSync(FRONTEND_DIST)) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(`<!doctype html>
<html lang="id">
<head><meta charset="utf-8"><title>Rayz Dashboard Backend</title></head>
<body style="background:#07090f;color:#e5e7eb;font-family:system-ui,sans-serif;padding:40px;">
  <h2>Rayz Bot Dashboard Backend Aktif</h2>
  <p>Build frontend React belum ditemukan di <code>frontend/dist</code>.</p>
  <pre style="background:#111827;padding:14px;border-radius:8px;">cd frontend && npm install && npm run build</pre>
</body>
</html>`);
        return;
    }

    const safeRel = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, "");
    let filePath = path.join(FRONTEND_DIST, safeRel === "/" ? "index.html" : safeRel);

    if (!filePath.startsWith(FRONTEND_DIST)) {
        sendJson(res, 403, { error: "Akses ditolak." });
        return;
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(FRONTEND_DIST, "index.html");
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";

    res.writeHead(200, {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
    });
    fs.createReadStream(filePath).pipe(res);
}

function createDashboardServer() {
    const logService = new LogService();
    const botManager = new BotManager(logService);
    const authService = new AuthService();
    const gitService = new GitService();

    logService.start();
    botManager.init();

    const server = http.createServer(async (req, res) => {
        if (!isLocalHostHeader(req.headers.host)) {
            sendJson(res, 403, { error: "Akses hanya diizinkan melalui localhost." });
            return;
        }

        const parsedUrl = new URL(req.url, `http://${HOST}:${DEFAULT_PORT}`);
        const pathname = parsedUrl.pathname;

        // ---------------- Public Auth & Health Routes ----------------
        if (req.method === "GET" && pathname === "/api/health") {
            sendJson(res, 200, { ok: true, timestamp: new Date().toISOString() });
            return;
        }

        if (req.method === "GET" && pathname === "/api/auth/session") {
            sendJson(res, 200, { authenticated: true });
            return;
        }

        if (req.method === "POST" && pathname === "/api/auth/login") {
            sendJson(res, 200, { authenticated: true });
            return;
        }

        if (req.method === "POST" && pathname === "/api/auth/logout") {
            sendJson(res, 200, { authenticated: true });
            return;
        }

        // ---------------- SSE: Live Log Stream ----------------
        if (req.method === "GET" && pathname === "/api/logs/stream") {
            res.writeHead(200, {
                "Content-Type": "text/event-stream; charset=utf-8",
                "Cache-Control": "no-cache, no-transform",
                Connection: "keep-alive",
                "X-Accel-Buffering": "no",
            });

            const lastEventIdHeader = req.headers["last-event-id"];
            const afterIdParam = parsedUrl.searchParams.get("afterId");
            const rawAfter = afterIdParam ?? lastEventIdHeader;
            const hasAfterId = rawAfter !== null && rawAfter !== undefined && rawAfter !== "";
            const afterId = hasAfterId ? Number(rawAfter) : null;

            let lastSentId = Number.isFinite(afterId) ? afterId : 0;

            res.write(`event: ready\ndata: ${JSON.stringify({ connected: true })}\n\n`);

            if (Number.isFinite(afterId) && hasAfterId) {
                const missed = logService.getLogs({
                    source: "events",
                    afterId,
                    limit: 500,
                });
                for (const entry of missed) {
                    if (entry.id > lastSentId) {
                        lastSentId = entry.id;
                        res.write(`id: ${entry.id}\nevent: log\ndata: ${JSON.stringify(entry)}\n\n`);
                    }
                }
            }

            const onEntry = (entry) => {
                if (!entry || entry.id <= lastSentId) return;
                lastSentId = entry.id;
                res.write(`id: ${entry.id}\nevent: log\ndata: ${JSON.stringify(entry)}\n\n`);
            };

            logService.on("entry", onEntry);

            const heartbeat = setInterval(() => {
                res.write(": ping\n\n");
            }, 15000);
            if (typeof heartbeat.unref === "function") heartbeat.unref();

            req.on("close", () => {
                clearInterval(heartbeat);
                logService.off("entry", onEntry);
            });
            return;
        }

        // ---------------- SSE: Realtime Status Stream ----------------
        if (req.method === "GET" && pathname === "/api/status/stream") {
            res.writeHead(200, {
                "Content-Type": "text/event-stream; charset=utf-8",
                "Cache-Control": "no-cache, no-transform",
                Connection: "keep-alive",
                "X-Accel-Buffering": "no",
            });

            const pushStatus = (statusObj) => {
                res.write(`event: status\ndata: ${JSON.stringify(statusObj)}\n\n`);
            };

            pushStatus(botManager.getStatus());

            const onStatus = (statusObj) => pushStatus(statusObj);
            botManager.on("status", onStatus);

            const tick = setInterval(() => {
                pushStatus(botManager.getStatus());
            }, 2000);
            if (typeof tick.unref === "function") tick.unref();

            req.on("close", () => {
                clearInterval(tick);
                botManager.off("status", onStatus);
            });
            return;
        }

        // ---------------- Protected REST API ----------------
        try {
            if (req.method === "PUT" && pathname === "/api/auth/key") {
                const body = await readJsonBody(req);
                authService.updateAccessKey(body.newKey);
                logService.appendSystemLog("system", "Kunci akses dashboard diperbarui.");
                sendJson(res, 200, { ok: true, message: "Kunci akses berhasil diperbarui." });
                return;
            }

            if (req.method === "GET" && pathname === "/api/status") {
                sendJson(res, 200, botManager.getStatus());
                return;
            }

            // Bot Process Control
            if (req.method === "POST" && pathname === "/api/bot/start") {
                sendJson(res, 200, await botManager.start());
                return;
            }
            if (req.method === "POST" && pathname === "/api/bot/stop") {
                sendJson(res, 200, await botManager.stop());
                return;
            }
            if (req.method === "POST" && pathname === "/api/bot/restart") {
                sendJson(res, 200, await botManager.restart());
                return;
            }
            if (req.method === "POST" && pathname === "/api/bot/update") {
                const body = await readJsonBody(req);
                sendJson(res, 200, botManager.updateVersion(body));
                return;
            }

            // WhatsApp Session Control
            if (req.method === "POST" && pathname === "/api/wa/login") {
                sendJson(res, 200, await botManager.waLogin());
                return;
            }
            if (req.method === "POST" && pathname === "/api/wa/logout") {
                sendJson(res, 200, await botManager.waLogout());
                return;
            }
            if (req.method === "POST" && pathname === "/api/wa/relogin") {
                sendJson(res, 200, await botManager.waRelogin());
                return;
            }

            // Logs
            if (req.method === "GET" && pathname === "/api/logs") {
                const source = parsedUrl.searchParams.get("source") || "events";
                const level = parsedUrl.searchParams.get("level") || "all";
                const search = parsedUrl.searchParams.get("search") || "";
                const limit = parsedUrl.searchParams.get("limit") || "300";
                const logs = logService.getLogs({ source, level, search, limit });
                sendJson(res, 200, {
                    source,
                    sources: logService.getAvailableSources(),
                    logs,
                });
                return;
            }

            // Config
            if (req.method === "GET" && pathname === "/api/config") {
                sendJson(res, 200, { config: readConfig() });
                return;
            }
            if (req.method === "PUT" && pathname === "/api/config") {
                const body = await readJsonBody(req);
                const updated = updateConfig(body);
                logService.appendSystemLog(
                    "system",
                    "Konfigurasi setting.js diperbarui melalui dashboard.",
                );
                sendJson(res, 200, { config: updated });
                return;
            }

            // GitHub Management
            if (req.method === "GET" && pathname === "/api/git/status") {
                sendJson(res, 200, await gitService.getStatus());
                return;
            }
            if (req.method === "POST" && pathname === "/api/git/init") {
                sendJson(res, 200, await gitService.initRepo());
                return;
            }
            if (req.method === "POST" && pathname === "/api/git/fetch") {
                sendJson(res, 200, await gitService.fetchRemoteBranches());
                return;
            }
            if (req.method === "POST" && pathname === "/api/git/checkout") {
                const body = await readJsonBody(req);
                sendJson(res, 200, await gitService.checkoutBranch(body));
                return;
            }
            if (req.method === "POST" && pathname === "/api/git/add") {
                sendJson(res, 200, await gitService.stageAll());
                return;
            }
            if (req.method === "POST" && pathname === "/api/git/commit") {
                const body = await readJsonBody(req);
                sendJson(res, 200, await gitService.commit(body.message));
                return;
            }
            if (req.method === "POST" && pathname === "/api/git/push") {
                const body = await readJsonBody(req);
                sendJson(res, 200, await gitService.push(body.branch));
                return;
            }
            if (req.method === "POST" && pathname === "/api/git/credentials") {
                const body = await readJsonBody(req);
                sendJson(res, 200, await gitService.setCredentials(body));
                return;
            }
            if (req.method === "DELETE" && pathname === "/api/git/credentials") {
                sendJson(res, 200, await gitService.clearCredentials());
                return;
            }
            if (req.method === "PUT" && pathname === "/api/git/author") {
                const body = await readJsonBody(req);
                sendJson(res, 200, await gitService.setAuthorConfig(body));
                return;
            }
            if (req.method === "PUT" && pathname === "/api/git/remote") {
                const body = await readJsonBody(req);
                sendJson(res, 200, await gitService.setRemoteUrl(body.url));
                return;
            }
            if (req.method === "POST" && pathname === "/api/git/unstage") {
                sendJson(res, 200, await gitService.unstageAll());
                return;
            }
            if (req.method === "POST" && pathname === "/api/git/pull") {
                const body = await readJsonBody(req);
                sendJson(res, 200, await gitService.pullRebase(body.branch));
                return;
            }
            if (req.method === "POST" && pathname === "/api/git/rebase-abort") {
                sendJson(res, 200, await gitService.abortRebase());
                return;
            }

            if (pathname.startsWith("/api/")) {
                sendJson(res, 404, { error: "Endpoint API tidak ditemukan." });
                return;
            }

            if (req.method !== "GET" && req.method !== "HEAD") {
                sendJson(res, 405, { error: "Metode tidak diizinkan." });
                return;
            }

            serveStaticFile(pathname, res);
        } catch (err) {
            sendJson(res, 400, { error: err.message || "Terjadi kesalahan server." });
        }
    });

    const closeAll = async () => {
        logService.stop();
        botManager.destroy();
        server.close();
    };

    return { server, logService, botManager, authService, gitService, closeAll };
}

function listenWithFallback(server, startPort, maxTries = 10) {
    return new Promise((resolve, reject) => {
        let port = startPort;
        let attempts = 0;

        const onError = (err) => {
            if (err.code === "EADDRINUSE" && attempts < maxTries) {
                attempts++;
                port++;
                server.listen(port, HOST);
            } else {
                server.off("listening", onListening);
                reject(err);
            }
        };

        const onListening = () => {
            server.off("error", onError);
            resolve(port);
        };

        server.on("error", onError);
        server.once("listening", onListening);
        server.listen(port, HOST);
    });
}

if (require.main === module) {
    const { server, authService, closeAll } = createDashboardServer();

    listenWithFallback(server, DEFAULT_PORT)
        .then((boundPort) => {
            console.log(`Rayz Dashboard berjalan di http://localhost:${boundPort} (bound to ${HOST})`);

        })
        .catch((err) => {
            console.error("Gagal menjalankan server dashboard:", err.message);
            process.exit(1);
        });

    const shutdown = () => {
        closeAll().finally(() => process.exit(0));
    };

    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
}

module.exports = {
    createDashboardServer,
};
