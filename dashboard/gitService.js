const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const ROOT_DIR = path.join(__dirname, "..");
const ASKPASS_PATH = path.join(__dirname, "gitAskPass.js");
const DEFAULT_REMOTE_URL = "https://github.com/Rakha-Rayz/Rayz-Bot.git";
const BRANCH_NAME_REGEX = /^[A-Za-z0-9._/-]+$/;

function diagnoseGitError(rawErr) {
    const text = String(rawErr || "");
    if (/Authentication failed|could not read Username|Invalid username or token|403|401/i.test(text)) {
        return "Autentikasi GitHub gagal. Untuk repo private, gunakan Username GitHub dan Personal Access Token (PAT) dengan izin repo/Contents Write (bukan password akun biasa).\n\nDetail: " + text;
    }
    if (/Repository not found|404/i.test(text)) {
        return "Repository tidak ditemukan atau akun tidak memiliki akses ke repo private tersebut. Periksa URL remote dan izin PAT.\n\nDetail: " + text;
    }
    if (/non-fast-forward|fetch first|rejected/i.test(text)) {
        return "Push ditolak karena branch remote memiliki commit yang belum ada di lokal. Klik 'Pull (Rebase)' terlebih dahulu lalu coba push lagi.\n\nDetail: " + text;
    }
    if (/Author identity unknown|Please tell me who you are/i.test(text)) {
        return "Identitas Git (user.name & user.email) belum diatur. Isi bagian Identitas Git terlebih dahulu.\n\nDetail: " + text;
    }
    if (/CONFLICT|could not apply/i.test(text)) {
        return "Terjadi konflik saat sinkronisasi. Anda dapat membatalkan rebase atau menyelesaikan konflik secara manual.\n\nDetail: " + text;
    }
    return text || "Operasi Git gagal.";
}

function validateBranchName(name) {
    const clean = String(name || "").trim();
    if (!clean || !BRANCH_NAME_REGEX.test(clean) || clean.includes("..") || clean.startsWith("-")) {
        throw new Error("Nama branch tidak valid.");
    }
    return clean;
}

class GitService {
    constructor() {
        // Kredensial hanya disimpan di memori sesi backend (tidak pernah ditulis ke source code)
        this.sessionCredentials = null;
    }

    isInitialized() {
        return fs.existsSync(path.join(ROOT_DIR, ".git"));
    }

    runGit(args, timeoutMs = 20000) {
        return new Promise((resolve, reject) => {
            const env = {
                ...process.env,
                GIT_TERMINAL_PROMPT: "0",
            };

            if (this.sessionCredentials?.username && this.sessionCredentials?.token) {
                env.GIT_ASKPASS = ASKPASS_PATH;
                env.RAYZ_GIT_USER = this.sessionCredentials.username;
                env.RAYZ_GIT_TOKEN = this.sessionCredentials.token;
            }

            const proc = spawn("git", args, {
                cwd: ROOT_DIR,
                env,
            });

            let stdout = "";
            let stderr = "";
            let settled = false;

            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                proc.kill("SIGKILL");
                reject(new Error(`Perintah git ${args[0]} timeout setelah ${Math.round(timeoutMs / 1000)} detik.`));
            }, timeoutMs);

            proc.stdout.on("data", (chunk) => {
                stdout += chunk.toString("utf8");
            });

            proc.stderr.on("data", (chunk) => {
                stderr += chunk.toString("utf8");
            });

            proc.on("error", (err) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                reject(err);
            });

            proc.on("close", (code) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve({ code, stdout: stdout.trimEnd(), stderr: stderr.trimEnd() });
            });
        });
    }

    hasStoredGitCredentials() {
        try {
            const credFile = path.join(os.homedir(), ".git-credentials");
            if (!fs.existsSync(credFile)) return false;
            const content = fs.readFileSync(credFile, "utf8");
            return content.includes("github.com");
        } catch {
            return false;
        }
    }

    async setCredentials({ username, token, persist = false }) {
        const cleanUser = String(username || "").trim();
        const cleanToken = String(token || "").trim();

        if (!cleanUser || !cleanToken) {
            throw new Error("Username dan Personal Access Token (PAT) wajib diisi.");
        }

        this.sessionCredentials = { username: cleanUser, token: cleanToken };

        if (persist) {
            if (!this.isInitialized()) {
                throw new Error("Inisialisasi repository Git terlebih dahulu sebelum menyimpan kredensial lokal.");
            }
            await this.runGit(["config", "--local", "credential.helper", "store"]);
            const credFile = path.join(os.homedir(), ".git-credentials");
            const existing = fs.existsSync(credFile) ? fs.readFileSync(credFile, "utf8").split("\n") : [];
            const filtered = existing.filter((line) => line.trim() && !line.includes("@github.com"));
            const encodedUser = encodeURIComponent(cleanUser);
            const encodedToken = encodeURIComponent(cleanToken);
            filtered.push(`https://${encodedUser}:${encodedToken}@github.com`);
            fs.writeFileSync(credFile, filtered.join("\n") + "\n", { mode: 0o600 });
        }

        return {
            message: persist
                ? "Kredensial GitHub aktif untuk sesi ini dan tersimpan di Git Credential Store lokal."
                : "Kredensial GitHub aktif untuk sesi dashboard saat ini.",
            status: await this.getStatus(),
        };
    }

    async clearCredentials() {
        this.sessionCredentials = null;
        try {
            const credFile = path.join(os.homedir(), ".git-credentials");
            if (fs.existsSync(credFile)) {
                const lines = fs
                    .readFileSync(credFile, "utf8")
                    .split("\n")
                    .filter((l) => l.trim() && !l.includes("@github.com"));
                fs.writeFileSync(credFile, lines.length ? lines.join("\n") + "\n" : "", { mode: 0o600 });
            }
        } catch {
            // Abaikan jika tidak ada akses ke ~/.git-credentials
        }
        return {
            message: "Kredensial GitHub untuk sesi dashboard telah dihapus.",
            status: await this.getStatus(),
        };
    }

    async getStatus() {
        const authInfo = {
            sessionConfigured: Boolean(this.sessionCredentials?.username && this.sessionCredentials?.token),
            sessionUsername: this.sessionCredentials?.username || null,
            credentialStoreConfigured: this.hasStoredGitCredentials(),
        };

        if (!this.isInitialized()) {
            return {
                initialized: false,
                targetRemoteUrl: DEFAULT_REMOTE_URL,
                originUrl: null,
                remoteMismatch: false,
                remotes: [],
                currentBranch: null,
                localBranches: [],
                remoteBranches: [],
                changedFiles: [],
                stagedFiles: [],
                conflictedFiles: [],
                rebaseInProgress: false,
                authorName: "",
                authorEmail: "",
                auth: authInfo,
                clean: true,
            };
        }

        const [
            remoteRes,
            symBranchRes,
            curBranchRes,
            localBrRes,
            remoteBrRes,
            statusRes,
            nameRes,
            emailRes,
        ] = await Promise.all([
            this.runGit(["remote", "-v"]),
            this.runGit(["symbolic-ref", "--short", "HEAD"]),
            this.runGit(["rev-parse", "--abbrev-ref", "HEAD"]),
            this.runGit(["for-each-ref", "--format=%(refname:short)", "refs/heads"]),
            this.runGit(["for-each-ref", "--format=%(refname:short)", "refs/remotes/origin"]),
            this.runGit(["status", "--porcelain=v1", "-uall"]),
            this.runGit(["config", "user.name"]),
            this.runGit(["config", "user.email"]),
        ]);

        const remotesMap = new Map();
        if (remoteRes.code === 0 && remoteRes.stdout) {
            for (const line of remoteRes.stdout.split("\n")) {
                const match = line.match(/^(\S+)\s+(\S+)\s+\((fetch|push)\)$/);
                if (match) {
                    remotesMap.set(match[1], match[2]);
                }
            }
        }

        const remotes = Array.from(remotesMap.entries()).map(([name, url]) => ({ name, url }));
        const originUrl = remotesMap.get("origin") || null;
        const remoteMismatch = Boolean(originUrl && originUrl !== DEFAULT_REMOTE_URL);

        const currentBranch =
            (symBranchRes.code === 0 && symBranchRes.stdout) ||
            (curBranchRes.code === 0 && curBranchRes.stdout && curBranchRes.stdout !== "HEAD"
                ? curBranchRes.stdout
                : null);

        const localBranches =
            localBrRes.code === 0 && localBrRes.stdout
                ? localBrRes.stdout.split("\n").map((b) => b.trim()).filter(Boolean)
                : [];

        const remoteBranches =
            remoteBrRes.code === 0 && remoteBrRes.stdout
                ? remoteBrRes.stdout
                      .split("\n")
                      .map((b) => b.trim())
                      .filter((b) => b && b !== "origin/HEAD" && b !== "origin")
                      .map((b) => b.replace(/^origin\//, ""))
                : [];

        const changedFiles = [];
        const stagedFiles = [];
        const conflictedFiles = [];

        if (statusRes.code === 0 && statusRes.stdout) {
            for (const line of statusRes.stdout.split("\n")) {
                if (line.length < 4) continue;
                const x = line[0];
                const y = line[1];
                const file = line.slice(3).trim();

                if (x === "U" || y === "U" || (x === "A" && y === "A") || (x === "D" && y === "D")) {
                    conflictedFiles.push({ status: `${x}${y}`, file });
                } else {
                    if (x !== " " && x !== "?") {
                        stagedFiles.push({ status: x, file });
                    }
                    if (y !== " " || x === "?") {
                        changedFiles.push({ status: x === "?" ? "??" : y, file });
                    }
                }
            }
        }

        const rebaseInProgress =
            fs.existsSync(path.join(ROOT_DIR, ".git", "rebase-merge")) ||
            fs.existsSync(path.join(ROOT_DIR, ".git", "rebase-apply"));

        return {
            initialized: true,
            targetRemoteUrl: DEFAULT_REMOTE_URL,
            originUrl,
            remoteMismatch,
            remotes,
            currentBranch,
            localBranches,
            remoteBranches,
            changedFiles,
            stagedFiles,
            conflictedFiles,
            rebaseInProgress,
            authorName: nameRes.code === 0 ? nameRes.stdout.trim() : "",
            authorEmail: emailRes.code === 0 ? emailRes.stdout.trim() : "",
            auth: authInfo,
            clean: changedFiles.length === 0 && stagedFiles.length === 0 && conflictedFiles.length === 0,
        };
    }

    async initRepo() {
        const actions = [];
        if (!this.isInitialized()) {
            const initRes = await this.runGit(["init"]);
            if (initRes.code !== 0) {
                throw new Error(diagnoseGitError(initRes.stderr));
            }
            actions.push("Repository Git diinisialisasi.");
        }

        const status = await this.getStatus();
        if (!status.originUrl) {
            const addRes = await this.runGit(["remote", "add", "origin", DEFAULT_REMOTE_URL]);
            if (addRes.code !== 0) {
                throw new Error(diagnoseGitError(addRes.stderr));
            }
            actions.push(`Remote origin ditambahkan (${DEFAULT_REMOTE_URL}).`);
        }

        return {
            message: actions.length ? actions.join(" ") : "Repository Git & remote origin sudah siap.",
            status: await this.getStatus(),
        };
    }

    async setAuthorConfig({ name, email }) {
        if (!this.isInitialized()) {
            throw new Error("Repository Git belum diinisialisasi.");
        }
        const cleanName = String(name || "").trim();
        const cleanEmail = String(email || "").trim();
        if (!cleanName || !cleanEmail) {
            throw new Error("Nama dan email author Git wajib diisi.");
        }

        await this.runGit(["config", "--local", "user.name", cleanName]);
        await this.runGit(["config", "--local", "user.email", cleanEmail]);

        return {
            message: `Identitas Git lokal diperbarui (${cleanName} <${cleanEmail}>).`,
            status: await this.getStatus(),
        };
    }

    async setRemoteUrl(url) {
        if (!this.isInitialized()) {
            throw new Error("Repository Git belum diinisialisasi.");
        }
        const cleanUrl = String(url || "").trim();
        if (!cleanUrl || (!cleanUrl.startsWith("https://") && !cleanUrl.startsWith("git@"))) {
            throw new Error("URL remote harus diawali https:// atau git@.");
        }
        if (cleanUrl.includes("@") && cleanUrl.startsWith("https://")) {
            throw new Error("Jangan masukkan username/token langsung ke URL remote. Gunakan form Autentikasi GitHub.");
        }

        const status = await this.getStatus();
        const args = status.originUrl
            ? ["remote", "set-url", "origin", cleanUrl]
            : ["remote", "add", "origin", cleanUrl];
        const res = await this.runGit(args);
        if (res.code !== 0) {
            throw new Error(diagnoseGitError(res.stderr));
        }
        return {
            message: `Remote origin diperbarui ke ${cleanUrl}.`,
            status: await this.getStatus(),
        };
    }

    async fetchRemoteBranches() {
        if (!this.isInitialized()) {
            throw new Error("Repository Git belum diinisialisasi.");
        }

        const lsRes = await this.runGit(["ls-remote", "--heads", "origin"], 15000);
        if (lsRes.code !== 0) {
            throw new Error(diagnoseGitError(lsRes.stderr || lsRes.stdout));
        }

        const remoteHeads = lsRes.stdout
            ? lsRes.stdout
                  .split("\n")
                  .map((line) => line.split("\t")[1] || "")
                  .filter((ref) => ref.startsWith("refs/heads/"))
                  .map((ref) => ref.replace("refs/heads/", ""))
            : [];

        await this.runGit(["fetch", "origin", "--prune"], 15000).catch(() => {});

        return {
            message: `Sinkronisasi remote selesai (${remoteHeads.length} branch ditemukan).`,
            remoteHeads,
            status: await this.getStatus(),
        };
    }

    async checkoutBranch({ branch, create = false }) {
        if (!this.isInitialized()) {
            throw new Error("Repository Git belum diinisialisasi.");
        }
        const target = validateBranchName(branch);
        const status = await this.getStatus();

        if (status.localBranches.includes(target)) {
            const res = await this.runGit(["checkout", target]);
            if (res.code !== 0) {
                throw new Error(diagnoseGitError(res.stderr));
            }
            return { message: `Beralih ke branch lokal '${target}'.`, status: await this.getStatus() };
        }

        if (status.remoteBranches.includes(target)) {
            const res = await this.runGit(["checkout", "-b", target, "--track", `origin/${target}`]);
            if (res.code !== 0) {
                throw new Error(diagnoseGitError(res.stderr));
            }
            return { message: `Branch '${target}' dibuat dari 'origin/${target}'.`, status: await this.getStatus() };
        }

        if (!create) {
            throw new Error(`Branch '${target}' belum ada di lokal maupun remote.`);
        }

        const res = await this.runGit(["checkout", "-b", target]);
        if (res.code !== 0) {
            throw new Error(diagnoseGitError(res.stderr));
        }
        return { message: `Branch baru '${target}' berhasil dibuat.`, status: await this.getStatus() };
    }

    async stageAll() {
        if (!this.isInitialized()) {
            throw new Error("Repository Git belum diinisialisasi.");
        }
        const res = await this.runGit(["add", "."]);
        if (res.code !== 0) {
            throw new Error(diagnoseGitError(res.stderr));
        }
        return { message: "Semua perubahan berhasil di-stage (git add .).", status: await this.getStatus() };
    }

    async unstageAll() {
        if (!this.isInitialized()) {
            throw new Error("Repository Git belum diinisialisasi.");
        }
        const res = await this.runGit(["reset", "HEAD"]);
        if (res.code !== 0 && !/Unstaged changes/i.test(res.stdout)) {
            // Pada repo tanpa commit pertama, gunakan git rm --cached -r .
            const unborn = await this.runGit(["rm", "--cached", "-r", "."]);
            if (unborn.code !== 0) {
                throw new Error(diagnoseGitError(res.stderr || unborn.stderr));
            }
        }
        return { message: "Semua file dikeluarkan dari staging area.", status: await this.getStatus() };
    }

    async commit(rawMessage) {
        if (!this.isInitialized()) {
            throw new Error("Repository Git belum diinisialisasi.");
        }
        const msg = String(rawMessage || "").trim();
        if (!msg) {
            throw new Error("Commit message tidak boleh kosong.");
        }

        const status = await this.getStatus();
        if (!status.authorName || !status.authorEmail) {
            throw new Error("Identitas Git (user.name & user.email) belum diatur. Isi di panel Identitas Git terlebih dahulu.");
        }

        if (status.stagedFiles.length === 0) {
            throw new Error("Tidak ada file yang di-stage. Jalankan Git Add terlebih dahulu.");
        }

        const res = await this.runGit(["commit", "-m", msg]);
        if (res.code !== 0) {
            throw new Error(diagnoseGitError(res.stderr || res.stdout));
        }
        return { message: res.stdout || "Commit berhasil dibuat.", status: await this.getStatus() };
    }

    async pullRebase(targetBranch) {
        if (!this.isInitialized()) {
            throw new Error("Repository Git belum diinisialisasi.");
        }
        const status = await this.getStatus();
        const branch = targetBranch ? validateBranchName(targetBranch) : status.currentBranch;
        if (!branch) {
            throw new Error("Pilih branch terlebih dahulu.");
        }

        const res = await this.runGit(["pull", "--rebase", "origin", branch], 25000);
        if (res.code !== 0) {
            throw new Error(diagnoseGitError(res.stderr || res.stdout));
        }
        return {
            message: res.stdout || `Berhasil pull --rebase dari origin/${branch}.`,
            status: await this.getStatus(),
        };
    }

    async abortRebase() {
        if (!this.isInitialized()) {
            throw new Error("Repository Git belum diinisialisasi.");
        }
        const res = await this.runGit(["rebase", "--abort"]);
        if (res.code !== 0) {
            throw new Error(diagnoseGitError(res.stderr));
        }
        return {
            message: "Rebase dibatalkan dengan aman.",
            status: await this.getStatus(),
        };
    }

    async push(targetBranch) {
        if (!this.isInitialized()) {
            throw new Error("Repository Git belum diinisialisasi.");
        }
        const status = await this.getStatus();
        if (!status.originUrl) {
            throw new Error("Remote 'origin' belum dikonfigurasi.");
        }

        const branch = targetBranch ? validateBranchName(targetBranch) : status.currentBranch;
        if (!branch) {
            throw new Error("Branch tujuan belum dipilih dan repository belum memiliki branch aktif.");
        }

        const refspec = status.currentBranch && status.currentBranch !== branch ? `HEAD:${branch}` : branch;
        const res = await this.runGit(["push", "-u", "origin", refspec], 30000);
        if (res.code !== 0) {
            throw new Error(diagnoseGitError(res.stderr || res.stdout));
        }

        return {
            message: res.stderr || res.stdout || `Berhasil push ke origin/${branch}.`,
            status: await this.getStatus(),
        };
    }
}

module.exports = {
    DEFAULT_REMOTE_URL,
    GitService,
};
