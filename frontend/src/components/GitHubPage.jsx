import React, { useCallback, useEffect, useState } from "react";
import { GitBranchIcon, LockIcon } from "./Icons.jsx";

export default function GitHubPage() {
    const [git, setGit] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);

    const [targetBranch, setTargetBranch] = useState("");
    const [newBranchName, setNewBranchName] = useState("");
    const [commitMsg, setCommitMsg] = useState("");
    const [feedback, setFeedback] = useState({ type: "", text: "" });

    // Auth Private Repo (Username + Personal Access Token)
    const [gitUser, setGitUser] = useState("");
    const [gitToken, setGitToken] = useState("");
    const [persistCreds, setPersistCreds] = useState(false);

    // Git Author Identity (user.name & user.email)
    const [authorName, setAuthorName] = useState("");
    const [authorEmail, setAuthorEmail] = useState("");

    // Remote URL Editor
    const [remoteUrl, setRemoteUrl] = useState("");

    const syncStateFromData = (data) => {
        setGit(data);
        setTargetBranch((prev) => prev || data.currentBranch || data.localBranches?.[0] || data.remoteBranches?.[0] || "");
        setAuthorName(data.authorName || "");
        setAuthorEmail(data.authorEmail || "");
        setRemoteUrl(data.originUrl || data.targetRemoteUrl || "");
        if (data.auth?.sessionUsername) {
            setGitUser(data.auth.sessionUsername);
        }
    };

    const loadStatus = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch("/api/git/status");
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Gagal memuat status Git.");
            syncStateFromData(data);
        } catch (err) {
            setFeedback({ type: "error", text: err.message });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadStatus();
    }, [loadStatus]);

    const runGitAction = async (endpoint, method = "POST", body = null) => {
        setBusy(true);
        setFeedback({ type: "", text: "" });
        try {
            const opts = { method };
            if (body) {
                opts.headers = { "Content-Type": "application/json" };
                opts.body = JSON.stringify(body);
            }
            const res = await fetch(endpoint, opts);
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Operasi Git gagal.");
            }
            if (data.status) {
                syncStateFromData(data.status);
            }
            if (data.message) {
                setFeedback({ type: "success", text: data.message });
            }
            return data;
        } catch (err) {
            setFeedback({ type: "error", text: err.message });
            return null;
        } finally {
            setBusy(false);
        }
    };

    if (loading && !git) {
        return (
            <section className="glass-panel panel-section">
                <p className="metric-sub">Memeriksa status repository Git...</p>
            </section>
        );
    }

    const allBranches = Array.from(
        new Set([...(git?.localBranches || []), ...(git?.remoteBranches || [])]),
    );
    const authActive = git?.auth?.sessionConfigured || git?.auth?.credentialStoreConfigured;

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Repository Summary */}
            <section className="glass-panel panel-section" aria-label="Repository GitHub">
                <div className="section-head">
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <GitBranchIcon />
                        <h2 className="section-title">GitHub Management</h2>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {!git?.initialized && (
                            <button
                                type="button"
                                className="ctrl-btn primary"
                                disabled={busy}
                                onClick={() => runGitAction("/api/git/init")}
                            >
                                Init Git & Setup Origin
                            </button>
                        )}
                        {git?.initialized && (
                            <>
                                <button
                                    type="button"
                                    className="icon-btn"
                                    disabled={busy}
                                    onClick={() => runGitAction("/api/git/fetch")}
                                >
                                    Sync Remote
                                </button>
                                <button
                                    type="button"
                                    className="icon-btn"
                                    disabled={busy || !git.originUrl}
                                    onClick={() =>
                                        runGitAction("/api/git/pull", "POST", {
                                            branch: targetBranch || git.currentBranch,
                                        })
                                    }
                                >
                                    Pull (Rebase)
                                </button>
                            </>
                        )}
                        <button type="button" className="icon-btn" disabled={busy} onClick={loadStatus}>
                            Refresh
                        </button>
                    </div>
                </div>

                <div className="metrics-grid">
                    <div className="metric-item">
                        <span className="metric-label">Status Repository</span>
                        <span className="metric-value">
                            {git?.initialized ? "Initialized" : "Belum Diinisialisasi"}
                        </span>
                        <span className="metric-sub">
                            {git?.clean
                                ? "Working tree bersih"
                                : `${(git?.changedFiles?.length || 0) + (git?.stagedFiles?.length || 0)} perubahan`}
                        </span>
                    </div>

                    <div className="metric-item">
                        <span className="metric-label">Active Branch</span>
                        <span className="metric-value mono">{git?.currentBranch || "-"}</span>
                        <span className="metric-sub">{allBranches.length} branch terdeteksi</span>
                    </div>

                    <div className="metric-item">
                        <span className="metric-label">Autentikasi GitHub</span>
                        <span className="metric-value">
                            {authActive ? "Siap (Terautentikasi)" : "Belum Diatur"}
                        </span>
                        <span className="metric-sub">
                            {git?.auth?.sessionConfigured
                                ? `Sesi: ${git.auth.sessionUsername}`
                                : git?.auth?.credentialStoreConfigured
                                  ? "Git Credential Store lokal"
                                  : "Diperlukan untuk repo private"}
                        </span>
                    </div>
                </div>

                {git?.rebaseInProgress && (
                    <div className="pairing-banner">
                        <span>Rebase sedang berlangsung atau tertunda karena konflik.</span>
                        <button
                            type="button"
                            className="ctrl-btn danger"
                            style={{ padding: "6px 12px" }}
                            disabled={busy}
                            onClick={() => runGitAction("/api/git/rebase-abort")}
                        >
                            Batalkan Rebase
                        </button>
                    </div>
                )}

                {git?.remoteMismatch && (
                    <p className="action-feedback">
                        Peringatan: Remote origin saat ini ({git.originUrl}) berbeda dengan target ({git.targetRemoteUrl}).
                    </p>
                )}
            </section>

            {/* Auth Private Repo + Git Author Identity */}
            <div className="two-col-grid">
                <form
                    className="glass-panel panel-section"
                    onSubmit={async (e) => {
                        e.preventDefault();
                        const res = await runGitAction("/api/git/credentials", "POST", {
                            username: gitUser,
                            token: gitToken,
                            persist: persistCreds,
                        });
                        if (res) setGitToken("");
                    }}
                >
                    <div className="section-head">
                        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                            <LockIcon />
                            <h2 className="section-title">Autentikasi Private Repo</h2>
                        </div>
                        {authActive && (
                            <button
                                type="button"
                                className="icon-btn"
                                disabled={busy}
                                onClick={() => runGitAction("/api/git/credentials", "DELETE")}
                            >
                                Hapus Kredensial
                            </button>
                        )}
                    </div>

                    <p className="metric-sub" style={{ whiteSpace: "normal" }}>
                        Untuk repository private HTTPS, masukkan Username GitHub dan Personal Access Token (PAT) dengan izin <code>repo</code> / <code>Contents: Read &amp; Write</code>.
                    </p>

                    <div className="form-grid">
                        <div className="form-field">
                            <label htmlFor="git-user">Username GitHub</label>
                            <input
                                id="git-user"
                                className="glass-input"
                                placeholder="Rakha-Rayz"
                                value={gitUser}
                                onChange={(e) => setGitUser(e.target.value)}
                                required
                            />
                        </div>

                        <div className="form-field">
                            <label htmlFor="git-pat">Personal Access Token (PAT)</label>
                            <input
                                id="git-pat"
                                type="password"
                                className="glass-input"
                                placeholder="ghp_xxxxxxxxxxxx"
                                value={gitToken}
                                onChange={(e) => setGitToken(e.target.value)}
                                required
                            />
                        </div>

                        <div className="form-field full">
                            <label className="checkbox-row">
                                <input
                                    type="checkbox"
                                    checked={persistCreds}
                                    onChange={(e) => setPersistCreds(e.target.checked)}
                                />
                                <span>Simpan permanen di Git Credential Store lokal (~/.git-credentials)</span>
                            </label>
                        </div>
                    </div>

                    <div>
                        <button
                            type="submit"
                            className="ctrl-btn accent"
                            disabled={busy || !gitUser.trim() || !gitToken.trim()}
                        >
                            Terapkan Kredensial
                        </button>
                    </div>
                </form>

                {git?.initialized && (
                    <div className="glass-panel panel-section">
                        <h2 className="section-title">Identitas Author & Remote URL</h2>

                        <form
                            className="form-grid"
                            onSubmit={(e) => {
                                e.preventDefault();
                                runGitAction("/api/git/author", "PUT", {
                                    name: authorName,
                                    email: authorEmail,
                                });
                            }}
                        >
                            <div className="form-field">
                                <label htmlFor="git-author-name">Git user.name</label>
                                <input
                                    id="git-author-name"
                                    className="glass-input"
                                    placeholder="Rakha"
                                    value={authorName}
                                    onChange={(e) => setAuthorName(e.target.value)}
                                    required
                                />
                            </div>

                            <div className="form-field">
                                <label htmlFor="git-author-email">Git user.email</label>
                                <input
                                    id="git-author-email"
                                    type="email"
                                    className="glass-input"
                                    placeholder="rakha@example.com"
                                    value={authorEmail}
                                    onChange={(e) => setAuthorEmail(e.target.value)}
                                    required
                                />
                            </div>

                            <div className="form-field full" style={{ alignItems: "flex-start" }}>
                                <button
                                    type="submit"
                                    className="icon-btn"
                                    disabled={busy || !authorName.trim() || !authorEmail.trim()}
                                >
                                    Simpan Identitas Git
                                </button>
                            </div>
                        </form>

                        <form
                            className="form-field"
                            onSubmit={(e) => {
                                e.preventDefault();
                                runGitAction("/api/git/remote", "PUT", { url: remoteUrl });
                            }}
                        >
                            <label htmlFor="git-remote-url">Remote Origin URL</label>
                            <div style={{ display: "flex", gap: 8 }}>
                                <input
                                    id="git-remote-url"
                                    className="glass-input"
                                    value={remoteUrl}
                                    onChange={(e) => setRemoteUrl(e.target.value)}
                                />
                                <button type="submit" className="icon-btn" disabled={busy || !remoteUrl.trim()}>
                                    Update
                                </button>
                            </div>
                        </form>
                    </div>
                )}
            </div>

            {/* Branch & Push Workflow */}
            {git?.initialized && (
                <div className="two-col-grid">
                    <section className="glass-panel panel-section" aria-label="Branch & Perubahan">
                        <h2 className="section-title">Branch & File Status</h2>

                        <div className="form-grid">
                            <div className="form-field">
                                <label htmlFor="git-branch-select">Pilih / Target Branch</label>
                                <div style={{ display: "flex", gap: 8 }}>
                                    <select
                                        id="git-branch-select"
                                        className="glass-select"
                                        style={{ flex: 1 }}
                                        value={targetBranch}
                                        onChange={(e) => setTargetBranch(e.target.value)}
                                    >
                                        {allBranches.length === 0 && <option value="">(Belum ada branch)</option>}
                                        {allBranches.map((b) => (
                                            <option key={b} value={b}>
                                                {b}
                                            </option>
                                        ))}
                                    </select>
                                    <button
                                        type="button"
                                        className="icon-btn"
                                        disabled={busy || !targetBranch}
                                        onClick={() =>
                                            runGitAction("/api/git/checkout", "POST", {
                                                branch: targetBranch,
                                                create: false,
                                            })
                                        }
                                    >
                                        Checkout
                                    </button>
                                </div>
                            </div>

                            <div className="form-field">
                                <label htmlFor="git-new-branch">Buat Branch Baru</label>
                                <div style={{ display: "flex", gap: 8 }}>
                                    <input
                                        id="git-new-branch"
                                        className="glass-input"
                                        placeholder="nama-branch"
                                        value={newBranchName}
                                        onChange={(e) => setNewBranchName(e.target.value)}
                                    />
                                    <button
                                        type="button"
                                        className="icon-btn"
                                        disabled={busy || !newBranchName.trim()}
                                        onClick={async () => {
                                            const res = await runGitAction("/api/git/checkout", "POST", {
                                                branch: newBranchName.trim(),
                                                create: true,
                                            });
                                            if (res) setNewBranchName("");
                                        }}
                                    >
                                        Buat
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="form-field">
                            <label>File Berubah ({git.changedFiles.length})</label>
                            <div className="file-list">
                                {git.changedFiles.length === 0 ? (
                                    <span className="metric-sub">Tidak ada perubahan unstaged.</span>
                                ) : (
                                    git.changedFiles.map((f, i) => (
                                        <div key={`${f.file}-${i}`} className="file-item">
                                            <span className="file-badge">{f.status}</span>
                                            <span>{f.file}</span>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>

                        <div className="form-field">
                            <div className="section-head">
                                <label>File Staged ({git.stagedFiles.length})</label>
                                {git.stagedFiles.length > 0 && (
                                    <button
                                        type="button"
                                        className="icon-btn"
                                        disabled={busy}
                                        onClick={() => runGitAction("/api/git/unstage")}
                                    >
                                        Unstage All
                                    </button>
                                )}
                            </div>
                            <div className="file-list">
                                {git.stagedFiles.length === 0 ? (
                                    <span className="metric-sub">Belum ada file di staging area.</span>
                                ) : (
                                    git.stagedFiles.map((f, i) => (
                                        <div key={`${f.file}-${i}`} className="file-item">
                                            <span className="file-badge">{f.status}</span>
                                            <span>{f.file}</span>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </section>

                    <section className="glass-panel panel-section" aria-label="Commit & Push">
                        <h2 className="section-title">Commit & Push ke GitHub</h2>

                        <div className="form-field">
                            <label htmlFor="git-commit-msg">Commit Message</label>
                            <input
                                id="git-commit-msg"
                                className="glass-input"
                                placeholder="Contoh: Fix: repair live logging system"
                                value={commitMsg}
                                onChange={(e) => setCommitMsg(e.target.value)}
                            />
                        </div>

                        <div className="control-actions">
                            <button
                                type="button"
                                className="ctrl-btn"
                                disabled={busy}
                                onClick={() => runGitAction("/api/git/add")}
                            >
                                Git Add (.)
                            </button>

                            <button
                                type="button"
                                className="ctrl-btn accent"
                                disabled={busy || !commitMsg.trim() || git.stagedFiles.length === 0}
                                onClick={async () => {
                                    const res = await runGitAction("/api/git/commit", "POST", {
                                        message: commitMsg,
                                    });
                                    if (res) setCommitMsg("");
                                }}
                            >
                                Commit
                            </button>

                            <button
                                type="button"
                                className="ctrl-btn primary"
                                disabled={busy || !git.originUrl}
                                onClick={() =>
                                    runGitAction("/api/git/push", "POST", {
                                        branch: targetBranch || git.currentBranch,
                                    })
                                }
                            >
                                Push
                            </button>
                        </div>

                        {feedback.text && (
                            <p
                                className={feedback.type === "error" ? "action-feedback" : "action-success"}
                                style={{ whiteSpace: "pre-wrap" }}
                            >
                                {feedback.text}
                            </p>
                        )}
                    </section>
                </div>
            )}
        </div>
    );
}
