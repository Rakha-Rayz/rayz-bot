const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { LOG_DIR, initLogger } = require("../lib/logger");
const { readJsonFile, writeJsonFile } = require("../modules/jsonStore");

const AUTH_FILE = path.join(LOG_DIR, "dashboard-auth.json");
const COOKIE_NAME = "rayz_session";
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function hashKey(key, salt) {
    return crypto.scryptSync(String(key), salt, 32).toString("hex");
}

function parseCookies(cookieHeader) {
    const out = {};
    if (!cookieHeader || typeof cookieHeader !== "string") return out;
    for (const part of cookieHeader.split(";")) {
        const idx = part.indexOf("=");
        if (idx === -1) continue;
        const name = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        if (name) out[name] = decodeURIComponent(val);
    }
    return out;
}

class AuthService {
    constructor() {
        initLogger();
        this.sessions = new Map();
        this.initialKey = null;
        this.ensureAuthConfig();
    }

    ensureAuthConfig() {
        const existing = readJsonFile(AUTH_FILE, null);
        if (existing && existing.salt && existing.keyHash) {
            return existing;
        }

        const envKey = process.env.RAYZ_DASHBOARD_KEY?.trim();
        const plainKey = envKey || crypto.randomBytes(4).toString("hex").toUpperCase();
        const salt = crypto.randomBytes(16).toString("hex");
        const record = {
            salt,
            keyHash: hashKey(plainKey, salt),
            createdAt: new Date().toISOString(),
        };
        writeJsonFile(AUTH_FILE, record);

        if (!envKey) {
            this.initialKey = plainKey;
        }
        return record;
    }

    getInitialKeyNotice() {
        return this.initialKey;
    }

    verifyAccessKey(inputKey) {
        if (!inputKey || typeof inputKey !== "string") return false;
        const record = this.ensureAuthConfig();
        const candidateHash = hashKey(inputKey.trim(), record.salt);
        const a = Buffer.from(candidateHash, "hex");
        const b = Buffer.from(record.keyHash, "hex");
        if (a.length !== b.length) return false;
        return crypto.timingSafeEqual(a, b);
    }

    updateAccessKey(newKey) {
        const clean = String(newKey || "").trim();
        if (clean.length < 4) {
            throw new Error("Kunci akses dashboard minimal 4 karakter.");
        }
        const salt = crypto.randomBytes(16).toString("hex");
        writeJsonFile(AUTH_FILE, {
            salt,
            keyHash: hashKey(clean, salt),
            updatedAt: new Date().toISOString(),
        });
        this.initialKey = null;
    }

    createSession() {
        const token = crypto.randomBytes(32).toString("hex");
        this.sessions.set(token, { expiresAt: Date.now() + SESSION_TTL_MS });
        return token;
    }

    isAuthenticated(req) {
        const cookies = parseCookies(req.headers.cookie);
        const token = cookies[COOKIE_NAME];
        if (!token) return false;

        const session = this.sessions.get(token);
        if (!session) return false;
        if (Date.now() > session.expiresAt) {
            this.sessions.delete(token);
            return false;
        }
        return true;
    }

    destroySession(req) {
        const cookies = parseCookies(req.headers.cookie);
        const token = cookies[COOKIE_NAME];
        if (token) {
            this.sessions.delete(token);
        }
    }

    buildSetCookie(token) {
        return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
    }

    buildClearCookie() {
        return `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
    }
}

module.exports = {
    AuthService,
};
