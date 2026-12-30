const crypto = require('node:crypto');
const { getTrackWithLyrics, formatDuration } = require('../../modules/yt-music-api');

let baileysCache = null;

async function loadBaileys() {
    if (baileysCache) return baileysCache;
    const candidates = [
        '@rexxhayanasi/elaina-baileys',
        '@rennzsync/baileys',
        'baileys',
        '@whiskeysockets/baileys'
    ];
    for (const pkg of candidates) {
        try {
            baileysCache = require(pkg);
            return baileysCache;
        } catch {
            try {
                baileysCache = await import(pkg);
                return baileysCache;
            } catch {}
        }
    }
    throw new Error('Package Baileys tidak ditemukan. Install @rexxhayanasi/elaina-baileys.');
}

const DEFAULT_QUERY = 'Too Little, Too Late - Laufey';
// const MAX_HTML_BYTES = 950 * 1024;
const DEFAULT_BOT_JID = '867051314767696@bot';

// Ubah menjadi true jika ingin bot juga mengirim pesan audio terpisah sebagai cadangan
const SEND_AUDIO_FALLBACK = false;

const BIZ_INTERACTIVE_NODES = [
    {
        tag: 'biz',
        attrs: {},
        content: [
            {
                tag: 'interactive',
                attrs: { type: 'native_flow', v: '1' },
                content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
            }
        ]
    }
];

function escapeHtml(str = '') {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeJsonForScript(data) {
    return JSON.stringify(data)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}

function stringifyEscapedJson(obj) {
    return JSON.stringify(obj).replace(/[\u007f-\uffff]/g, (chr) =>
        '\\u' + ('0000' + chr.charCodeAt(0).toString(16)).slice(-4)
    );
}

function readQuotedMessageText(quotedMessage) {
    if (!quotedMessage || typeof quotedMessage !== 'object') return '';
    return (
        quotedMessage.conversation ||
        quotedMessage.extendedTextMessage?.text ||
        quotedMessage.imageMessage?.caption ||
        quotedMessage.videoMessage?.caption ||
        quotedMessage.documentMessage?.caption ||
        ''
    ).trim();
}

function tokenizeArgs(rawText = '') {
    const tokens = [];
    const regex = /"([^"]*)"|'([^']*)'|(\S+)/g;
    let match;
    while ((match = regex.exec(String(rawText || ''))) !== null) {
        const value = match[1] !== undefined ? match[1] : match[2] !== undefined ? match[2] : match[3];
        tokens.push({ value, index: match.index });
    }
    return tokens;
}

function clampNumber(val, min, max, fallback) {
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
}

function parseOctaveValue(rawVal = '') {
    const val = String(rawVal || '').trim().toLowerCase();
    if (['r', 'rendah', 'low', 'lower', '-1', '-12'].includes(val)) {
        return { key: 'r', semitones: -12, label: 'Lebih rendah' };
    }
    if (['h', 't', 'tinggi', 'high', 'higher', '+1', '1', '12', '+12'].includes(val)) {
        return { key: 'h', semitones: 12, label: 'Lebih tinggi' };
    }
    if (['a', 'asli', 'normal', 'ori', 'original', '0'].includes(val)) {
        return { key: 'a', semitones: 0, label: 'Asli' };
    }
    return null;
}

function formatSpeedLabel(speed = 1) {
    const rounded = Math.round(Number(speed) * 100) / 100;
    return `${String(rounded).replace('.', ',')}×`;
}

function parseFlagsAndQuery(rawText = '') {
    const text = String(rawText || '').trim();
    const tokens = tokenizeArgs(text);

    let isNormal = false;
    let normalTokenPos = -1;
    let firstEffectTokenPos = -1;
    let isHelp = false;
    let flagError = '';

    const audioEffects = {
        speed: 1,
        semitones: 0,
        octaveSemitones: 0,
        octaveKey: 'a',
        octaveLabel: 'Asli'
    };

    const queryTokens = [];

    for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i].value;
        const lower = tok.toLowerCase();

        if (lower === '--help' || lower === '-h' || (tokens.length === 1 && ['help', 'tutor', 'tutorial'].includes(lower))) {
            isHelp = true;
            continue;
        }

        if (lower === '--normal') {
            isNormal = true;
            if (normalTokenPos === -1) normalTokenPos = i;
            continue;
        }

        if (lower === '-nada' || lower === '--nada') {
            if (firstEffectTokenPos === -1) firstEffectTokenPos = i;
            const nextTok = tokens[i + 1]?.value;
            if (nextTok === undefined) {
                flagError = 'Nilai untuk flag `-nada` belum diisi. Contoh: `-nada "+5"` (rentang -8 sampai +6).';
                break;
            }
            const parsed = Number(String(nextTok).replace(',', '.'));
            if (!Number.isFinite(parsed)) {
                flagError = `Nilai \`-nada "${nextTok}"\` tidak valid. Gunakan angka dari -8 sampai +6 (contoh: \`-nada "+5"\`).`;
                break;
            }
            audioEffects.semitones = Math.round(clampNumber(parsed, -8, 6, 0));
            i++;
            continue;
        }

        if (lower === '-kecepatan' || lower === '--kecepatan') {
            if (firstEffectTokenPos === -1) firstEffectTokenPos = i;
            const nextTok = tokens[i + 1]?.value;
            if (nextTok === undefined) {
                flagError = 'Nilai untuk flag `-kecepatan` belum diisi. Contoh: `-kecepatan "1,25"` (rentang 0,5 sampai 1,25).';
                break;
            }
            const parsed = Number(String(nextTok).replace(',', '.'));
            if (!Number.isFinite(parsed)) {
                flagError = `Nilai \`-kecepatan "${nextTok}"\` tidak valid. Gunakan angka dari 0,5 sampai 1,25 (contoh: \`-kecepatan "1,25"\`).`;
                break;
            }
            audioEffects.speed = Math.round(clampNumber(parsed, 0.5, 1.25, 1) * 100) / 100;
            i++;
            continue;
        }

        if (lower === '-oktaf' || lower === '--oktaf') {
            if (firstEffectTokenPos === -1) firstEffectTokenPos = i;
            const nextTok = tokens[i + 1]?.value;
            if (nextTok === undefined) {
                flagError = 'Nilai untuk flag `-oktaf` belum diisi. Pilih `r` (rendah), `a` (asli), atau `h` (tinggi).';
                break;
            }
            const oct = parseOctaveValue(nextTok);
            if (!oct) {
                flagError = `Nilai \`-oktaf "${nextTok}"\` tidak valid. Gunakan \`r\` (rendah), \`a\` (asli), atau \`h\` (tinggi).`;
                break;
            }
            audioEffects.octaveKey = oct.key;
            audioEffects.octaveSemitones = oct.semitones;
            audioEffects.octaveLabel = oct.label;
            i++;
            continue;
        }

        queryTokens.push(tok);
    }

    if (!flagError && firstEffectTokenPos !== -1) {
        if (!isNormal) {
            flagError = 'Flag `-nada`, `-kecepatan`, dan `-oktaf` hanya bisa dipakai bersama `--normal` (dan `--normal` wajib ditulis lebih dulu).\nContoh: `.spotify fairy --normal -nada "+5" -kecepatan "1,25" -oktaf "h"`';
        } else if (normalTokenPos > firstEffectTokenPos) {
            flagError = 'Urutan flag salah: `--normal` wajib ditulis duluan sebelum `-nada`, `-kecepatan`, atau `-oktaf`.\nContoh: `.spotify fairy --normal -nada "+5" -kecepatan "1,25" -oktaf "h"`';
        }
    }

    const cleaned = queryTokens.join(' ').replace(/\s+/g, ' ').trim();
    return { isNormal, isHelp, flagError, audioEffects, cleaned };
}

function extractSpotifyInput(ctx = {}, msg = {}) {
    let rawInput = '';

    if (typeof ctx?.text === 'string' && ctx.text.trim()) {
        rawInput = ctx.text.trim();
    } else if (Array.isArray(ctx?.args) && ctx.args.length > 0) {
        rawInput = ctx.args.join(' ').trim();
    } else if (typeof ctx?.args === 'string' && ctx.args.trim()) {
        rawInput = ctx.args.trim();
    } else {
        const rawMsgText =
            msg?.message?.conversation ||
            msg?.message?.extendedTextMessage?.text ||
            msg?.message?.imageMessage?.caption ||
            msg?.message?.videoMessage?.caption ||
            '';

        if (typeof rawMsgText === 'string' && rawMsgText.trim()) {
            const prefix = ctx?.usedPrefix || '';
            const commandName = ctx?.cmd || 'spotify';
            const trimmed = rawMsgText.trim();

            if (prefix && trimmed.toLowerCase().startsWith(`${prefix}${commandName}`.toLowerCase())) {
                rawInput = trimmed.slice(prefix.length + commandName.length).trim();
            } else {
                const match = trimmed.match(/^[.!\/#$~]?\s*(?:spotify|web)\b\s*([\s\S]*)$/i);
                if (match && match[1]) rawInput = match[1].trim();
            }
        }
    }

    const parsed = parseFlagsAndQuery(rawInput);
    if (parsed.isHelp || parsed.flagError || parsed.cleaned) {
        return {
            query: parsed.cleaned || DEFAULT_QUERY,
            isNormal: parsed.isNormal,
            isHelp: parsed.isHelp,
            flagError: parsed.flagError,
            audioEffects: parsed.audioEffects
        };
    }

    const quotedFromCtx = readQuotedMessageText(ctx?.contextInfo?.quotedMessage);
    if (quotedFromCtx) {
        const qParsed = parseFlagsAndQuery(quotedFromCtx);
        return {
            query: qParsed.cleaned || DEFAULT_QUERY,
            isNormal: parsed.isNormal || qParsed.isNormal,
            isHelp: qParsed.isHelp,
            flagError: qParsed.flagError,
            audioEffects: parsed.audioEffects
        };
    }

    const quotedFromMsg = readQuotedMessageText(
        msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage
    );
    if (quotedFromMsg) {
        const qParsed = parseFlagsAndQuery(quotedFromMsg);
        return {
            query: qParsed.cleaned || DEFAULT_QUERY,
            isNormal: parsed.isNormal || qParsed.isNormal,
            isHelp: qParsed.isHelp,
            flagError: qParsed.flagError,
            audioEffects: parsed.audioEffects
        };
    }

    return {
        query: DEFAULT_QUERY,
        isNormal: parsed.isNormal,
        isHelp: false,
        flagError: '',
        audioEffects: parsed.audioEffects
    };
}

function buildSpotifyTutorial(prefix = '.', cmd = 'spotify') {
    const p = `${prefix}${cmd}`;
    return [
        `🎵 *Panduan Penggunaan ${p}*`,
        '',
        '1️⃣ *Mode Player Interaktif (Default)*',
        `Ketik: \`${p} judul lagu\``,
        `Contoh: \`${p} fairy\``,
        '• Menampilkan pemutar musik interaktif lengkap dengan lirik.',
        '• Ketuk ikon titik tiga *(⋮)* di kanan atas player untuk membuka menu *Suara* (Gaya suara, Kecepatan, Nada, Oktaf) serta *Tema & Lirik*.',
        '',
        '2️⃣ *Mode Normal (Gambar + Audio Biasa, Tanpa Lirik)*',
        `Ketik: \`${p} judul lagu --normal\``,
        `Contoh: \`${p} fairy --normal\``,
        '',
        '3️⃣ *Ubah Nada, Kecepatan & Oktaf di Mode Normal*',
        'Aturan penting: *`--normal` wajib ditulis duluan*, sedangkan `-nada`, `-kecepatan`, dan `-oktaf` boleh bebas urutannya.',
        '',
        '• *-nada* : atur tinggi/rendah nada dari *-8* sampai *+6* semiton (contoh: `-nada "+5"` atau `-nada -3`)',
        '• *-kecepatan* : atur tempo dari *0,5* sampai *1,25* (boleh koma/titik, contoh: `-kecepatan "1,25"` atau `-kecepatan 0.8`)',
        '• *-oktaf* : geser oktaf suara:',
        '   ◦ `r` = Lebih rendah',
        '   ◦ `a` = Asli (normal)',
        '   ◦ `h` = Lebih tinggi',
        '',
        '📌 *Contoh Lengkap:*',
        `\`${p} fairy --normal -nada "+5" -kecepatan "1,25" -oktaf "h"\``,
        `\`${p} fairy --normal -oktaf r -kecepatan 0,8 -nada -2\``
    ].join('\n');
}

function extractQuery(ctx = {}, msg = {}) {
    return extractSpotifyInput(ctx, msg).query;
}

function pickInitialLyricState(lyrics = {}) {
    const timed = Array.isArray(lyrics.timed) ? lyrics.timed : [];
    const lines = Array.isArray(lyrics.lines) ? lyrics.lines : [];

    if (timed.length > 0) {
        const first = timed.find((t) => t.text && !/^\[.*\]$/.test(t.text)) || timed[0];
        return {
            initialTimeSec: 0,
            initialLyric: first?.text || '♪'
        };
    }

    const cleanLine = lines.find((l) => l && !/^\[.*\]$/.test(l) && !/^lyrics?:/i.test(l));
    return {
        initialTimeSec: 0,
        initialLyric: cleanLine || 'Lirik tidak tersedia untuk lagu ini'
    };
}

function buildSpotifyHtml({
    title,
    artist,
    coverDataUri,
    audioDataUri = '',
    lyrics = { timed: [], lines: [] },
    durationSeconds = 233,
    explicit = false,
    palette = {},
    sourceTop = 'Memainkan dari Pencarian',
    sourceTitle = 'Pencarian Terakhir'
}) {
    const bgTop = palette.top || '#31454f';
    const bgMid = palette.mid || '#1f2b31';
    const bgBottom = palette.bottom || '#121212';
    const accent = palette.accent || '#1ed760';

    const safeDuration = Math.max(1, Number(durationSeconds) || 233);
    const { initialTimeSec, initialLyric } = pickInitialLyricState(lyrics);

    const clientData = {
        durationSec: safeDuration,
        initialTimeSec,
        hasAudio: Boolean(audioDataUri),
        audioDataUri: audioDataUri || '',
        timedLyrics: Array.isArray(lyrics.timed) ? lyrics.timed : [],
        plainLyrics: Array.isArray(lyrics.lines) ? lyrics.lines : [],
        autoPalette: { top: bgTop, mid: bgMid, bottom: bgBottom }
    };

    const explicitBadgeHtml = explicit
        ? `<span class="explicit-badge" aria-label="Explicit">E</span>`
        : '';

    const audioTagHtml = audioDataUri
        ? `<audio id="player-audio" preload="auto" playsinline></audio>`
        : '';

    return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<style>
  :root {
    --bg-top: ${bgTop};
    --bg-mid: ${bgMid};
    --bg-bottom: ${bgBottom};
    --accent: ${accent};
    --ink: #ffffff;
    --ink-muted: rgba(255, 255, 255, 0.72);
    --track-bg: rgba(255, 255, 255, 0.22);
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0; padding: 0; width: 100%; background: #121212; color: var(--ink);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    overflow-x: hidden; user-select: none;
  }
  .player {
    position: relative; width: 100%; padding: 14px 20px 18px;
    background: linear-gradient(180deg, var(--bg-top) 0%, var(--bg-mid) 54%, var(--bg-bottom) 100%);
    transition: background 0.45s ease;
  }
  .topbar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
  .icon-btn {
    background: none; border: none; color: var(--ink); padding: 4px; margin: 0;
    display: inline-flex; align-items: center; justify-content: center; cursor: pointer; border-radius: 50%;
  }
  .icon-btn:active { opacity: 0.65; transform: scale(0.94); }
  .source-info { text-align: center; line-height: 1.25; min-width: 0; padding: 0 8px; }
  .source-top {
    font-size: 11px; font-weight: 400; color: rgba(255, 255, 255, 0.88);
    letter-spacing: 0.1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .source-name {
    font-size: 12px; font-weight: 700; color: #ffffff;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .cover-stage {
    position: relative; width: 100%; aspect-ratio: 1 / 1; border-radius: 10px;
    overflow: hidden; box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45); background: rgba(0, 0, 0, 0.25);
  }
  .cover-img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .lyrics-drawer {
    position: absolute; inset: 0; background: rgba(14, 18, 20, 0.88);
    backdrop-filter: blur(8px); padding: 16px; overflow-y: auto;
    display: none; flex-direction: column; gap: 10px;
  }
  .lyrics-drawer.open { display: flex; }
  .lyrics-drawer-header {
    display: flex; align-items: center; justify-content: space-between;
    font-size: 11px; font-weight: 700; letter-spacing: 0.6px; text-transform: uppercase;
    color: var(--ink-muted); padding-bottom: 6px; border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  }
  .lyric-item {
    font-size: 15px; font-weight: 700; line-height: 1.4;
    color: rgba(255, 255, 255, 0.5); cursor: pointer; transition: color 0.2s ease;
  }
  .lyric-item.active { color: #ffffff; }
  .lyric-spotlight {
    margin: 22px 0 22px; min-height: 24px; font-size: 16px; font-weight: 700;
    line-height: 1.35; color: #ffffff; cursor: pointer; display: -webkit-box;
    -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  .meta-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .meta-text { min-width: 0; flex: 1; }
  .track-title {
    font-size: 20px; font-weight: 700; line-height: 1.22; letter-spacing: -0.3px;
    color: #ffffff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .artist-row { display: flex; align-items: center; gap: 6px; margin-top: 3px; }
  .explicit-badge {
    display: inline-flex; align-items: center; justify-content: center;
    width: 14px; height: 14px; border-radius: 2px; background: #b3b3b3;
    color: #121212; font-size: 9px; font-weight: 800; flex-shrink: 0;
  }
  .artist-name {
    font-size: 14px; font-weight: 500; color: var(--ink-muted);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .add-btn {
    width: 28px; height: 28px; border-radius: 50%; border: 2px solid #ffffff;
    background: transparent; color: #ffffff; display: inline-flex;
    align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; padding: 0;
    transition: all 0.2s ease;
  }
  .add-btn.saved { background: var(--accent); border-color: var(--accent); color: #121212; }
  .progress-section { margin-top: 16px; }
  .progress-wrap { position: relative; height: 16px; display: flex; align-items: center; cursor: pointer; touch-action: none; }
  .progress-track { width: 100%; height: 3.5px; background: var(--track-bg); border-radius: 999px; position: relative; }
  .progress-fill { height: 100%; width: 0%; background: #ffffff; border-radius: 999px; position: relative; }
  .progress-thumb {
    position: absolute; right: -5px; top: 50%; transform: translateY(-50%);
    width: 10px; height: 10px; border-radius: 50%; background: #ffffff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
  }
  .time-row {
    display: flex; justify-content: space-between; margin-top: 2px;
    font-size: 11.5px; font-weight: 500; color: rgba(255, 255, 255, 0.68); font-variant-numeric: tabular-nums;
  }
  .controls { display: flex; align-items: center; justify-content: space-between; margin-top: 10px; }
  .ctrl-btn {
    position: relative; background: none; border: none; color: #ffffff; padding: 6px;
    display: inline-flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer;
  }
  .ctrl-btn:active { transform: scale(0.92); }
  .ctrl-btn.active { color: var(--accent); }
  .active-dot { width: 4px; height: 4px; border-radius: 50%; background: var(--accent); margin-top: 3px; opacity: 0; }
  .ctrl-btn.active .active-dot { opacity: 1; }
  .play-btn {
    width: 60px; height: 60px; border-radius: 50%; border: none; background: #ffffff; color: #121212;
    display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35); padding: 0;
  }
  .play-btn:active { transform: scale(0.95); }

  /* Sheet Suara & Tema */
  .theme-sheet {
    position: absolute; left: 10px; right: 10px; bottom: 10px;
    background: rgba(28, 28, 32, 0.96);
    backdrop-filter: blur(22px);
    -webkit-backdrop-filter: blur(22px);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 22px; padding: 10px 16px 16px;
    display: none; flex-direction: column; gap: 12px;
    z-index: 30; box-shadow: 0 18px 42px rgba(0, 0, 0, 0.72);
    max-height: 86%; overflow-y: auto;
  }
  .theme-sheet.open { display: flex; }
  .sheet-grabber {
    width: 36px; height: 4px; border-radius: 999px;
    background: rgba(255, 255, 255, 0.25); margin: 0 auto 2px;
  }
  .sheet-tabs {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
  }
  .tab-pills {
    display: inline-flex; background: rgba(255, 255, 255, 0.08);
    padding: 3px; border-radius: 999px; gap: 2px;
  }
  .tab-pill {
    border: none; background: transparent; color: rgba(255, 255, 255, 0.68);
    font-size: 11.5px; font-weight: 600; padding: 5px 12px; border-radius: 999px; cursor: pointer;
  }
  .tab-pill.active { background: rgba(255, 255, 255, 0.2); color: #ffffff; }
  .sheet-close-btn {
    border: none; background: rgba(255, 255, 255, 0.1); color: #ffffff;
    width: 26px; height: 26px; border-radius: 50%; font-size: 12px;
    display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
  }
  .tab-panel { display: none; flex-direction: column; gap: 14px; }
  .tab-panel.active { display: flex; }

  .sound-header {
    display: flex; align-items: center; justify-content: space-between;
  }
  .sound-title { font-size: 21px; font-weight: 700; letter-spacing: -0.3px; }
  .reset-btn {
    border: none; background: none; color: rgba(255, 255, 255, 0.88);
    font-size: 12.5px; font-weight: 600; cursor: pointer; padding: 4px 2px;
  }
  .reset-btn:active { opacity: 0.6; }

  .sound-row {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
  }
  .sound-label { font-size: 14px; font-weight: 600; color: #ffffff; }
  .sound-value { font-size: 13px; font-weight: 600; color: rgba(255, 255, 255, 0.72); font-variant-numeric: tabular-nums; }

  .preset-wrap { position: relative; display: inline-flex; align-items: center; }
  .preset-select {
    appearance: none; -webkit-appearance: none;
    background: rgba(255, 255, 255, 0.13); color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 999px;
    padding: 7px 30px 7px 14px; font-size: 13px; font-weight: 600;
    cursor: pointer; outline: none;
  }
  .preset-select option { background: #1e1e22; color: #ffffff; }
  .preset-chevron {
    position: absolute; right: 11px; pointer-events: none;
    color: rgba(255, 255, 255, 0.85); font-size: 10px; line-height: 1;
  }

  .slider-block { display: flex; flex-direction: column; gap: 6px; }
  .tick-slider-wrap {
    position: relative; height: 34px; display: flex; align-items: center;
  }
  .tick-bars {
    position: absolute; inset: 0 6px; display: flex; align-items: center;
    justify-content: space-between; pointer-events: none;
  }
  .tick-bar {
    width: 1.5px; height: 12px; border-radius: 2px; background: rgba(255, 255, 255, 0.28);
  }
  .tick-bar.center { height: 18px; background: rgba(255, 255, 255, 0.55); }
  .range-input {
    position: relative; z-index: 2; width: 100%; margin: 0;
    -webkit-appearance: none; appearance: none; background: transparent; cursor: pointer;
  }
  .range-input::-webkit-slider-runnable-track { height: 30px; background: transparent; }
  .range-input::-webkit-slider-thumb {
    -webkit-appearance: none; appearance: none;
    width: 5px; height: 28px; border-radius: 999px;
    background: #ffffff; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.65);
  }
  .range-input::-moz-range-thumb {
    width: 5px; height: 28px; border-radius: 999px; border: none;
    background: #ffffff; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.65);
  }
  .scale-labels {
    display: flex; justify-content: space-between; padding: 0 2px;
    font-size: 10.5px; color: rgba(255, 255, 255, 0.5); font-variant-numeric: tabular-nums;
  }

  .seg-control {
    display: grid; grid-template-columns: repeat(3, 1fr);
    background: rgba(255, 255, 255, 0.09); border-radius: 999px; padding: 3px; gap: 3px;
  }
  .seg-btn {
    border: none; background: transparent; color: rgba(255, 255, 255, 0.8);
    font-size: 12px; font-weight: 600; padding: 7px 6px; border-radius: 999px;
    cursor: pointer; transition: background 0.18s ease, color 0.18s ease;
  }
  .seg-btn.active { background: rgba(255, 255, 255, 0.24); color: #ffffff; }

  .swatches { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .swatch { width: 28px; height: 28px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, 0.35); cursor: pointer; padding: 0; }
  .sheet-action {
    width: 100%; background: rgba(255, 255, 255, 0.12); color: #ffffff; border: none;
    border-radius: 10px; padding: 10px 12px; font-size: 12.5px; font-weight: 600; cursor: pointer; text-align: left;
  }
</style>
</head>
<body>
<div class="player" id="player">
  ${audioTagHtml}
  <div class="topbar">
    <button class="icon-btn" id="btn-collapse" title="Tampilkan / Tutup Lirik">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="6 9 12 15 18 9"></polyline>
      </svg>
    </button>
    <div class="source-info">
      <div class="source-top">${escapeHtml(sourceTop)}</div>
      <div class="source-name">${escapeHtml(sourceTitle)}</div>
    </div>
    <button class="icon-btn" id="btn-menu" title="Suara &amp; Opsi">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
        <circle cx="12" cy="5" r="1.75"></circle>
        <circle cx="12" cy="12" r="1.75"></circle>
        <circle cx="12" cy="19" r="1.75"></circle>
      </svg>
    </button>
  </div>

  <div class="cover-stage">
    <img class="cover-img" id="cover-img" src="${coverDataUri}" alt="Cover" />
    <div class="lyrics-drawer" id="lyrics-drawer">
      <div class="lyrics-drawer-header">
        <span>Lirik Lagu</span>
        <span id="close-lyrics" style="cursor:pointer;color:#fff;">Tutup ✕</span>
      </div>
      <div id="lyrics-list"></div>
    </div>
  </div>

  <div class="lyric-spotlight" id="lyric-spotlight" title="Ketuk untuk melihat semua lirik">${escapeHtml(initialLyric)}</div>

  <div class="meta-row">
    <div class="meta-text">
      <div class="track-title">${escapeHtml(title)}</div>
      <div class="artist-row">
        ${explicitBadgeHtml}
        <span class="artist-name">${escapeHtml(artist)}</span>
      </div>
    </div>
    <button class="add-btn" id="btn-add" title="Simpan ke Koleksi">
      <svg id="add-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
        <path d="M12 5v14M5 12h14"></path>
      </svg>
    </button>
  </div>

  <div class="progress-section">
    <div class="progress-wrap" id="progress-wrap">
      <div class="progress-track">
        <div class="progress-fill" id="progress-fill">
          <div class="progress-thumb"></div>
        </div>
      </div>
    </div>
    <div class="time-row">
      <span id="time-current">0:00</span>
      <span id="time-total">${formatDuration(safeDuration)}</span>
    </div>
  </div>

  <div class="controls">
    <button class="ctrl-btn active" id="btn-shuffle" title="Acak">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
        <path d="M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"></path>
      </svg>
      <span class="active-dot"></span>
    </button>

    <button class="ctrl-btn" id="btn-prev" title="Awal / -10d">
      <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
        <path d="M6 5h2v14H6V5zm3.5 7 9.5 6V6l-9.5 6z"></path>
      </svg>
    </button>

    <button class="play-btn" id="btn-play" title="Putar / Jeda">
      <svg id="play-icon" viewBox="0 0 24 24" width="26" height="26" fill="currentColor">
        <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.86-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"></path>
      </svg>
    </button>

    <button class="ctrl-btn" id="btn-next" title="+10d">
      <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
        <path d="M16 5h2v14h-2V5zM5 6v12l9.5-6L5 6z"></path>
      </svg>
    </button>

    <button class="ctrl-btn" id="btn-timer" title="Timer">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="13.5" r="7.5"></circle>
        <path d="M12 13.5V9.8"></path>
        <path d="M9.5 3h5"></path>
        <path d="M12 3v3"></path>
      </svg>
      <span class="active-dot"></span>
    </button>
  </div>

  <div class="theme-sheet" id="theme-sheet">
    <div class="sheet-grabber"></div>
    <div class="sheet-tabs">
      <div class="tab-pills">
        <button class="tab-pill active" data-tab="sound">Suara</button>
        <button class="tab-pill" data-tab="theme">Tema &amp; Lirik</button>
      </div>
      <button class="sheet-close-btn" id="close-sheet" title="Tutup">✕</button>
    </div>

    <div class="tab-panel active" id="panel-sound">
      <div class="sound-header">
        <span class="sound-title">Suara</span>
        <button class="reset-btn" id="btn-reset-sound">Atur ulang</button>
      </div>

      <div class="sound-row">
        <span class="sound-label">Gaya suara</span>
        <div class="preset-wrap">
          <select class="preset-select" id="sound-preset">
            <option value="asli">Asli</option>
            <option value="bass_tebal">Bass tebal</option>
            <option value="jernih">Jernih</option>
            <option value="lirih">Lirih</option>
            <option value="konser">Konser</option>
            <option value="keliling">Keliling</option>
            <option value="lofi">Lo-fi</option>
            <option value="pelan_gema">Pelan + gema</option>
            <option value="cepat">Cepat</option>
            <option value="melesat">Melesat</option>
          </select>
          <span class="preset-chevron">⌄</span>
        </div>
      </div>

      <div class="slider-block">
        <div class="sound-row">
          <span class="sound-label">Kecepatan</span>
          <span class="sound-value" id="speed-val">1,0×</span>
        </div>
        <div class="tick-slider-wrap">
          <div class="tick-bars" id="speed-ticks"></div>
          <input class="range-input" id="speed-slider" type="range" min="0.5" max="1.25" step="0.05" value="1" />
        </div>
        <div class="scale-labels">
          <span>0,5×</span><span>0,63×</span><span>0,8×</span><span>1,0×</span><span>1,25×</span>
        </div>
      </div>

      <div class="slider-block">
        <div class="sound-row">
          <span class="sound-label">Nada</span>
          <span class="sound-value" id="pitch-val">Asli</span>
        </div>
        <div class="tick-slider-wrap">
          <div class="tick-bars" id="pitch-ticks"></div>
          <input class="range-input" id="pitch-slider" type="range" min="-8" max="6" step="1" value="0" />
        </div>
        <div class="scale-labels">
          <span>-8</span><span>-4</span><span>0</span><span>+3</span><span>+6</span>
        </div>
      </div>

      <div class="slider-block">
        <span class="sound-label">Oktaf</span>
        <div class="seg-control" id="octave-group">
          <button class="seg-btn" data-octave="-12">Lebih rendah</button>
          <button class="seg-btn active" data-octave="0">Asli</button>
          <button class="seg-btn" data-octave="12">Lebih tinggi</button>
        </div>
      </div>
    </div>

    <div class="tab-panel" id="panel-theme">
      <div class="sound-label">Warna Background</div>
      <div class="swatches" id="swatches">
        <button class="swatch" data-theme="auto" title="Sesuaikan Gambar" style="background:linear-gradient(135deg, ${bgTop}, ${bgMid});"></button>
        <button class="swatch" data-top="#344752" data-mid="#212d34" style="background:#344752;"></button>
        <button class="swatch" data-top="#522b36" data-mid="#311920" style="background:#522b36;"></button>
        <button class="swatch" data-top="#1f4d3b" data-mid="#132e23" style="background:#1f4d3b;"></button>
        <button class="swatch" data-top="#4a3860" data-mid="#2b2038" style="background:#4a3860;"></button>
        <button class="swatch" data-top="#594326" data-mid="#332615" style="background:#594326;"></button>
      </div>
      <button class="sheet-action" id="btn-toggle-all-lyrics">Buka / Tutup Lirik Penuh</button>
    </div>
  </div>
</div>

<script>
(function() {
  var DATA = ${safeJsonForScript(clientData)};
  var root = document.documentElement;
  var audioEl = document.getElementById('player-audio');
  var coverImg = document.getElementById('cover-img');
  var spotlightEl = document.getElementById('lyric-spotlight');
  var drawerEl = document.getElementById('lyrics-drawer');
  var lyricsListEl = document.getElementById('lyrics-list');
  var progressWrap = document.getElementById('progress-wrap');
  var progressFill = document.getElementById('progress-fill');
  var timeCurrEl = document.getElementById('time-current');
  var timeTotalEl = document.getElementById('time-total');
  var playBtn = document.getElementById('btn-play');
  var playIcon = document.getElementById('play-icon');
  var addBtn = document.getElementById('btn-add');
  var addIcon = document.getElementById('add-icon');
  var shuffleBtn = document.getElementById('btn-shuffle');
  var timerBtn = document.getElementById('btn-timer');
  var themeSheet = document.getElementById('theme-sheet');

  var presetSelect = document.getElementById('sound-preset');
  var speedSlider = document.getElementById('speed-slider');
  var speedValEl = document.getElementById('speed-val');
  var pitchSlider = document.getElementById('pitch-slider');
  var pitchValEl = document.getElementById('pitch-val');
  var octaveGroup = document.getElementById('octave-group');

  var durationSec = DATA.durationSec || 233;
  var currentTime = 0;
  var isPlaying = false;
  var isSaved = false;
  var activeLyricIdx = -1;
  var dragging = false;

  var SOUND_PRESETS = {
    asli:       { low: 0, mid: 0, high: 0, lp: 22000, gain: 1.0, reverb: 0,    delay: 0.11, feedback: 0.25, surround: false },
    bass_tebal: { low: 8, mid: -2, high: 1, lp: 20000, gain: 0.96, reverb: 0,   delay: 0.11, feedback: 0.2,  surround: false },
    jernih:     { low: -2, mid: 2.5, high: 6, lp: 22000, gain: 0.98, reverb: 0, delay: 0.11, feedback: 0.2,  surround: false },
    lirih:      { low: 1, mid: 2, high: -5, lp: 4200, gain: 0.72, reverb: 0.08, delay: 0.09, feedback: 0.18, surround: false },
    konser:     { low: 3, mid: 0, high: 3, lp: 18000, gain: 0.92, reverb: 0.34, delay: 0.12, feedback: 0.38, surround: false },
    keliling:   { low: 1, mid: 0, high: 2, lp: 20000, gain: 0.95, reverb: 0.16, delay: 0.05, feedback: 0.22, surround: true  },
    lofi:       { low: 2, mid: 3, high: -7, lp: 2200, gain: 0.9,  reverb: 0.12, delay: 0.08, feedback: 0.2,  surround: false },
    pelan_gema: { low: 2, mid: 0, high: -2, lp: 5500, gain: 0.92, reverb: 0.38, delay: 0.14, feedback: 0.4,  surround: false, speed: 0.85 },
    cepat:      { low: 0, mid: 1, high: 1.5, lp: 22000, gain: 1.0, reverb: 0,  delay: 0.11, feedback: 0.2,  surround: false, speed: 1.15 },
    melesat:    { low: 0, mid: 1, high: 2, lp: 22000, gain: 1.0, reverb: 0,    delay: 0.11, feedback: 0.2,  surround: false, speed: 1.25, semitones: 2 }
  };

  var soundState = {
    preset: 'asli',
    speed: 1,
    semitones: 0,
    octaveSemitones: 0
  };

  function buildTicks(containerId, count, centerIdx) {
    var el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = '';
    for (var i = 0; i < count; i++) {
      var bar = document.createElement('span');
      bar.className = 'tick-bar' + (i === centerIdx ? ' center' : '');
      el.appendChild(bar);
    }
  }
  buildTicks('speed-ticks', 16, 10);
  buildTicks('pitch-ticks', 15, 8);

  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec));
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function applyPalette(top, mid, bottom) {
    root.style.setProperty('--bg-top', top);
    root.style.setProperty('--bg-mid', mid);
    root.style.setProperty('--bg-bottom', bottom || '#121212');
  }

  function extractCanvasColor() {
    try {
      var canvas = document.createElement('canvas');
      canvas.width = 24;
      canvas.height = 24;
      var ctx2d = canvas.getContext('2d');
      if (!ctx2d || !coverImg.complete || !coverImg.naturalWidth) return;
      ctx2d.drawImage(coverImg, 0, 0, 24, 24);
      var pixels = ctx2d.getImageData(0, 0, 24, 24).data;
      var rSum = 0, gSum = 0, bSum = 0, count = 0;
      for (var i = 0; i < pixels.length; i += 4) {
        var r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
        var luma = 0.299 * r + 0.587 * g + 0.114 * b;
        if (luma < 20 || luma > 235) continue;
        rSum += r; gSum += g; bSum += b; count++;
      }
      if (!count) return;
      var rr = Math.round((rSum / count) * 0.42);
      var gg = Math.round((gSum / count) * 0.42);
      var bb = Math.round((bSum / count) * 0.42);
      var top = 'rgb(' + rr + ',' + gg + ',' + bb + ')';
      var mid = 'rgb(' + Math.round(rr * 0.62) + ',' + Math.round(gg * 0.62) + ',' + Math.round(bb * 0.62) + ')';
      DATA.autoPalette = { top: top, mid: mid, bottom: '#121212' };
      applyPalette(top, mid, '#121212');
    } catch (e) {}
  }

  if (coverImg && DATA.autoPalette.top === '#31454f') {
    if (coverImg.complete) extractCanvasColor();
    else coverImg.addEventListener('load', extractCanvasColor);
  }

  function renderLyricsList() {
    lyricsListEl.innerHTML = '';
    var items = DATA.timedLyrics.length > 0
      ? DATA.timedLyrics.map(function(t) { return { text: t.text, timeSec: t.timeMs / 1000 }; })
      : DATA.plainLyrics.map(function(l) { return { text: l, timeSec: null }; });

    if (items.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'lyric-item active';
      empty.textContent = 'Lirik tidak tersedia untuk lagu ini.';
      lyricsListEl.appendChild(empty);
      return;
    }

    items.forEach(function(item, idx) {
      var div = document.createElement('div');
      div.className = 'lyric-item' + (idx === activeLyricIdx ? ' active' : '');
      div.textContent = item.text;
      if (item.timeSec !== null) {
        div.addEventListener('click', function() {
          seekTo(item.timeSec);
          if (!isPlaying) startPlayback();
        });
      }
      lyricsListEl.appendChild(div);
    });
  }

  function syncLyricToTime(sec) {
    if (DATA.timedLyrics.length > 0) {
      var ms = sec * 1000;
      var foundIdx = -1;
      for (var i = 0; i < DATA.timedLyrics.length; i++) {
        if (DATA.timedLyrics[i].timeMs <= ms + 250) foundIdx = i;
        else break;
      }
      if (foundIdx === -1) foundIdx = 0;
      if (foundIdx !== activeLyricIdx) {
        activeLyricIdx = foundIdx;
        spotlightEl.textContent = DATA.timedLyrics[foundIdx].text;
        var nodes = lyricsListEl.children;
        for (var j = 0; j < nodes.length; j++) {
          nodes[j].classList.toggle('active', j === foundIdx);
        }
        if (drawerEl.classList.contains('open') && nodes[foundIdx]) {
          nodes[foundIdx].scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      }
    } else if (DATA.plainLyrics.length > 0) {
      var approxIdx = Math.min(
        DATA.plainLyrics.length - 1,
        Math.floor((sec / durationSec) * DATA.plainLyrics.length)
      );
      if (approxIdx !== activeLyricIdx) {
        activeLyricIdx = approxIdx;
        spotlightEl.textContent = DATA.plainLyrics[approxIdx];
      }
    }
  }

  function updateUI() {
    var pct = Math.min(100, Math.max(0, (currentTime / durationSec) * 100));
    progressFill.style.width = pct.toFixed(2) + '%';
    timeCurrEl.textContent = fmt(currentTime);
    syncLyricToTime(currentTime);
  }

  function updatePlayButton() {
    if (isPlaying) {
      playIcon.innerHTML = '<rect x="6.5" y="5" width="3.8" height="14" rx="1"></rect><rect x="13.7" y="5" width="3.8" height="14" rx="1"></rect>';
    } else {
      playIcon.innerHTML = '<path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.86-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"></path>';
    }
  }

  var audioArrayBuffer = null;
  var audioCtx = null;
  var decodedBuffer = null;
  var bufferSource = null;
  var webAudioStartCtxTime = 0;
  var webAudioOffset = 0;
  var usingWebAudio = false;
  var audioBlobReady = false;
  var dspNodes = null;
  var surroundPhase = 0;
  var surroundTimer = null;

  function decodeBase64ToBytes(dataUri) {
    try {
      var commaIdx = dataUri.indexOf(',');
      if (commaIdx === -1) return null;
      var header = dataUri.slice(0, commaIdx);
      var b64 = dataUri.slice(commaIdx + 1);
      var mimeMatch = header.match(/^data:([^;]+)/i);
      var mime = mimeMatch ? mimeMatch[1] : 'audio/ogg';
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return { bytes: bytes, mime: mime };
    } catch (e) {
      return null;
    }
  }

  if (DATA.audioDataUri) {
    var decodedUri = decodeBase64ToBytes(DATA.audioDataUri);
    if (decodedUri) {
      audioArrayBuffer = decodedUri.bytes.buffer.slice(0);
      if (audioEl && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
        try {
          var blob = new Blob([decodedUri.bytes], { type: decodedUri.mime });
          audioEl.src = URL.createObjectURL(blob);
          audioBlobReady = true;
        } catch (e) {}
      }
      if (audioEl && !audioBlobReady) {
        audioEl.src = DATA.audioDataUri;
      }
    } else if (audioEl) {
      audioEl.src = DATA.audioDataUri;
    }
  }

  function hasActiveSoundEffects() {
    return (
      soundState.preset !== 'asli' ||
      Math.abs(soundState.speed - 1) > 0.001 ||
      soundState.semitones !== 0 ||
      soundState.octaveSemitones !== 0
    );
  }

  function ensureDspGraph() {
    if (!audioCtx || dspNodes) return dspNodes;
    var low = audioCtx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 110;

    var mid = audioCtx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 800;
    mid.Q.value = 1.0;

    var high = audioCtx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 4200;

    var tone = audioCtx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 22000;

    var master = audioCtx.createGain();
    master.gain.value = 1.0;

    var panner = typeof audioCtx.createStereoPanner === 'function'
      ? audioCtx.createStereoPanner()
      : null;

    var delay = audioCtx.createDelay(1.0);
    delay.delayTime.value = 0.11;
    var feedback = audioCtx.createGain();
    feedback.gain.value = 0.25;
    var wet = audioCtx.createGain();
    wet.gain.value = 0;

    low.connect(mid);
    mid.connect(high);
    high.connect(tone);
    tone.connect(master);

    if (panner) {
      master.connect(panner);
      panner.connect(audioCtx.destination);
    } else {
      master.connect(audioCtx.destination);
    }

    tone.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(audioCtx.destination);

    dspNodes = { low: low, mid: mid, high: high, tone: tone, master: master, panner: panner, delay: delay, feedback: feedback, wet: wet };
    return dspNodes;
  }

  function applyDspParameters() {
    var prof = SOUND_PRESETS[soundState.preset] || SOUND_PRESETS.asli;
    if (dspNodes && audioCtx) {
      dspNodes.low.gain.value = prof.low;
      dspNodes.mid.gain.value = prof.mid;
      dspNodes.high.gain.value = prof.high;
      dspNodes.tone.frequency.value = prof.lp;
      dspNodes.master.gain.value = prof.gain;
      dspNodes.delay.delayTime.value = prof.delay;
      dspNodes.feedback.gain.value = prof.feedback;
      dspNodes.wet.gain.value = prof.reverb;
      if (dspNodes.panner && !prof.surround) {
        dspNodes.panner.pan.value = 0;
      }
    }

    if (prof.surround) {
      if (!surroundTimer) {
        surroundTimer = setInterval(function() {
          if (dspNodes && dspNodes.panner && isPlaying && usingWebAudio) {
            surroundPhase += 0.14;
            dspNodes.panner.pan.value = Math.sin(surroundPhase) * 0.72;
          }
        }, 80);
      }
    } else if (surroundTimer) {
      clearInterval(surroundTimer);
      surroundTimer = null;
    }

    if (bufferSource) {
      if (usingWebAudio && audioCtx) {
        var now = audioCtx.currentTime;
        var prevRate = bufferSource.playbackRate.value || 1;
        webAudioOffset = Math.min(durationSec, webAudioOffset + Math.max(0, now - webAudioStartCtxTime) * prevRate);
        webAudioStartCtxTime = now;
      }
      bufferSource.playbackRate.value = soundState.speed;
      if (bufferSource.detune) {
        bufferSource.detune.value = (soundState.semitones + soundState.octaveSemitones) * 100;
      }
    }
  }

  function updateSoundUI() {
    if (presetSelect) presetSelect.value = soundState.preset;
    if (speedSlider) speedSlider.value = String(soundState.speed);
    if (speedValEl) speedValEl.textContent = String(soundState.speed).replace('.', ',') + '×';
    if (pitchSlider) pitchSlider.value = String(soundState.semitones);
    if (pitchValEl) {
      if (soundState.semitones === 0) pitchValEl.textContent = 'Asli';
      else pitchValEl.textContent = (soundState.semitones > 0 ? '+' : '') + soundState.semitones + ' semiton';
    }
    if (octaveGroup) {
      var btns = octaveGroup.querySelectorAll('.seg-btn');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('active', Number(btns[i].dataset.octave) === soundState.octaveSemitones);
      }
    }
  }

  function onSoundChanged() {
    updateSoundUI();
    applyDspParameters();
    if (isPlaying && !usingWebAudio && hasActiveSoundEffects() && audioArrayBuffer) {
      if (audioEl) {
        currentTime = audioEl.currentTime || currentTime;
        try { audioEl.pause(); } catch (e) {}
      }
      playViaWebAudio(currentTime);
    }
  }

  function stopWebAudioNode() {
    if (bufferSource) {
      try {
        bufferSource.onended = null;
        bufferSource.stop();
      } catch (e) {}
      bufferSource = null;
    }
  }

  function playViaWebAudio(startAt) {
    if (!audioArrayBuffer) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      audioCtx.resume().catch(function() {});
    }
    ensureDspGraph();
    applyDspParameters();

    var startPlay = function(buf) {
      if (!isPlaying) return;
      stopWebAudioNode();
      usingWebAudio = true;
      if (buf.duration && isFinite(buf.duration)) {
        durationSec = buf.duration;
        timeTotalEl.textContent = fmt(durationSec);
      }
      var offset = Math.min(durationSec, Math.max(0, startAt || 0));
      var src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = soundState.speed;
      if (src.detune) {
        src.detune.value = (soundState.semitones + soundState.octaveSemitones) * 100;
      }
      if (dspNodes) src.connect(dspNodes.low);
      else src.connect(audioCtx.destination);

      src.onended = function() {
        if (usingWebAudio && isPlaying && bufferSource === src) {
          currentTime = 0;
          webAudioOffset = 0;
          pausePlayback();
          updateUI();
        }
      };
      webAudioOffset = offset;
      webAudioStartCtxTime = audioCtx.currentTime;
      bufferSource = src;
      try { src.start(0, offset); } catch (e) {}
    };

    if (decodedBuffer) {
      startPlay(decodedBuffer);
    } else {
      try {
        audioCtx.decodeAudioData(audioArrayBuffer.slice(0), function(buf) {
          decodedBuffer = buf;
          startPlay(buf);
        }, function() {});
      } catch (e) {}
    }
  }

  function seekTo(sec) {
    currentTime = Math.min(durationSec, Math.max(0, sec));
    if (usingWebAudio) {
      webAudioOffset = currentTime;
      if (isPlaying) playViaWebAudio(currentTime);
    } else if (audioEl) {
      try { audioEl.currentTime = currentTime; } catch (e) {}
    }
    updateUI();
  }

  function startPlayback() {
    isPlaying = true;
    updatePlayButton();
    if ((usingWebAudio || hasActiveSoundEffects()) && audioArrayBuffer) {
      playViaWebAudio(currentTime);
      return;
    }
    if (audioEl) {
      try {
        if (Math.abs((audioEl.currentTime || 0) - currentTime) > 0.5) {
          audioEl.currentTime = currentTime;
        }
        var p = audioEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(function() {
            playViaWebAudio(currentTime);
          });
        }
      } catch (e) {
        playViaWebAudio(currentTime);
      }
    } else if (audioArrayBuffer) {
      playViaWebAudio(currentTime);
    }
  }

  function pausePlayback() {
    if (usingWebAudio && audioCtx && bufferSource) {
      var rate = bufferSource.playbackRate ? bufferSource.playbackRate.value : soundState.speed;
      currentTime = Math.min(durationSec, webAudioOffset + Math.max(0, audioCtx.currentTime - webAudioStartCtxTime) * rate);
      webAudioOffset = currentTime;
    }
    isPlaying = false;
    updatePlayButton();
    stopWebAudioNode();
    if (audioEl) {
      try { audioEl.pause(); } catch (e) {}
    }
  }

  if (audioEl) {
    audioEl.addEventListener('loadedmetadata', function() {
      if (audioEl.duration && isFinite(audioEl.duration)) {
        durationSec = audioEl.duration;
        timeTotalEl.textContent = fmt(durationSec);
      }
    });
    audioEl.addEventListener('timeupdate', function() {
      if (!dragging && !usingWebAudio && !audioEl.paused) {
        currentTime = audioEl.currentTime || 0;
        updateUI();
      }
    });
    audioEl.addEventListener('error', function() {
      if (isPlaying && audioArrayBuffer) {
        playViaWebAudio(currentTime);
      }
    });
    audioEl.addEventListener('ended', function() {
      currentTime = 0;
      pausePlayback();
      updateUI();
    });
  }

  playBtn.addEventListener('click', function() {
    if (isPlaying) pausePlayback();
    else startPlayback();
  });

  document.getElementById('btn-prev').addEventListener('click', function() {
    seekTo(currentTime > 4 ? Math.max(0, currentTime - 10) : 0);
  });

  document.getElementById('btn-next').addEventListener('click', function() {
    seekTo(currentTime + 10);
  });

  shuffleBtn.addEventListener('click', function() {
    shuffleBtn.classList.toggle('active');
  });

  timerBtn.addEventListener('click', function() {
    timerBtn.classList.toggle('active');
  });

  addBtn.addEventListener('click', function() {
    isSaved = !isSaved;
    addBtn.classList.toggle('saved', isSaved);
    addIcon.innerHTML = isSaved
      ? '<polyline points="20 6 9 17 4 12"></polyline>'
      : '<path d="M12 5v14M5 12h14"></path>';
  });

  function seekAtClientX(clientX) {
    var rect = progressWrap.getBoundingClientRect();
    var ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    seekTo(ratio * durationSec);
  }

  progressWrap.addEventListener('pointerdown', function(e) {
    dragging = true;
    seekAtClientX(e.clientX);
  });
  window.addEventListener('pointermove', function(e) {
    if (dragging) seekAtClientX(e.clientX);
  });
  window.addEventListener('pointerup', function() {
    dragging = false;
  });

  function toggleLyrics() {
    drawerEl.classList.toggle('open');
    themeSheet.classList.remove('open');
  }
  spotlightEl.addEventListener('click', toggleLyrics);
  document.getElementById('close-lyrics').addEventListener('click', toggleLyrics);
  document.getElementById('btn-collapse').addEventListener('click', toggleLyrics);
  document.getElementById('btn-toggle-all-lyrics').addEventListener('click', toggleLyrics);

  document.getElementById('btn-menu').addEventListener('click', function() {
    themeSheet.classList.toggle('open');
  });
  document.getElementById('close-sheet').addEventListener('click', function() {
    themeSheet.classList.remove('open');
  });

  // Tab switcher di dalam sheet titik tiga
  var tabPills = document.querySelectorAll('.tab-pill');
  for (var t = 0; t < tabPills.length; t++) {
    tabPills[t].addEventListener('click', function() {
      var target = this.dataset.tab;
      for (var k = 0; k < tabPills.length; k++) {
        tabPills[k].classList.toggle('active', tabPills[k].dataset.tab === target);
      }
      document.getElementById('panel-sound').classList.toggle('active', target === 'sound');
      document.getElementById('panel-theme').classList.toggle('active', target === 'theme');
    });
  }

  // Event kontrol Suara
  if (presetSelect) {
    presetSelect.addEventListener('change', function() {
      var key = this.value;
      soundState.preset = key;
      var prof = SOUND_PRESETS[key];
      if (prof && typeof prof.speed === 'number') {
        soundState.speed = prof.speed;
      } else if (key === 'asli') {
        soundState.speed = 1;
        soundState.semitones = 0;
        soundState.octaveSemitones = 0;
      }
      if (prof && typeof prof.semitones === 'number') {
        soundState.semitones = prof.semitones;
      }
      onSoundChanged();
    });
  }

  if (speedSlider) {
    speedSlider.addEventListener('input', function() {
      soundState.speed = Number(this.value) || 1;
      onSoundChanged();
    });
  }

  if (pitchSlider) {
    pitchSlider.addEventListener('input', function() {
      soundState.semitones = parseInt(this.value, 10) || 0;
      onSoundChanged();
    });
  }

  if (octaveGroup) {
    octaveGroup.addEventListener('click', function(e) {
      var btn = e.target.closest('.seg-btn');
      if (!btn) return;
      soundState.octaveSemitones = parseInt(btn.dataset.octave, 10) || 0;
      onSoundChanged();
    });
  }

  document.getElementById('btn-reset-sound').addEventListener('click', function() {
    soundState = { preset: 'asli', speed: 1, semitones: 0, octaveSemitones: 0 };
    onSoundChanged();
  });

  document.getElementById('swatches').addEventListener('click', function(e) {
    var btn = e.target.closest('.swatch');
    if (!btn) return;
    if (btn.dataset.theme === 'auto') {
      applyPalette(DATA.autoPalette.top, DATA.autoPalette.mid, DATA.autoPalette.bottom);
    } else {
      applyPalette(btn.dataset.top, btn.dataset.mid, '#121212');
    }
  });

  renderLyricsList();
  updatePlayButton();
  updateSoundUI();
  updateUI();

  function syncAndroidBridgeHeight() {
    try {
      var playerEl = document.getElementById('player');
      if (playerEl && window.AndroidBridge && typeof window.AndroidBridge.updateSize === 'function') {
        var h = Math.ceil(playerEl.getBoundingClientRect().height);
        if (h > 0) window.AndroidBridge.updateSize(h);
      }
    } catch (e) {}
  }
  syncAndroidBridgeHeight();
  window.addEventListener('load', syncAndroidBridgeHeight);

  // Timer sinkronisasi progres untuk Web Audio / fallback sandbox
  setInterval(function() {
    if (!isPlaying || dragging) return;
    if (usingWebAudio && audioCtx && bufferSource) {
      var rate = bufferSource.playbackRate ? bufferSource.playbackRate.value : soundState.speed;
      currentTime = webAudioOffset + Math.max(0, audioCtx.currentTime - webAudioStartCtxTime) * rate;
      if (currentTime >= durationSec) {
        currentTime = 0;
        webAudioOffset = 0;
        pausePlayback();
      }
    } else if (audioEl && !audioEl.paused) {
      currentTime = audioEl.currentTime || currentTime;
    } else if (!DATA.hasAudio) {
      currentTime += 0.5 * soundState.speed;
      if (currentTime >= durationSec) {
        currentTime = 0;
        pausePlayback();
      }
    }
    updateUI();
  }, 500);
})();
</script>
</body>
</html>`;
}

async function resolveNormalCoverImage(track) {
    if (track?.thumbnailUrl) {
        try {
            const res = await fetch(track.thumbnailUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36'
                },
                signal: AbortSignal.timeout(10000)
            });
            if (res.ok) {
                const buf = Buffer.from(await res.arrayBuffer());
                if (buf.length > 0) return buf;
            }
        } catch {}
    }

    if (typeof track?.coverDataUri === 'string') {
        const match = track.coverDataUri.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
        if (match && match[2]) {
            return Buffer.from(match[2], 'base64');
        }
    }

    return null;
}

function buildNormalEffectSummary(audioEffects = {}) {
    const parts = [];
    if (audioEffects.speed && Math.abs(audioEffects.speed - 1) > 0.001) {
        parts.push(`Kecepatan ${formatSpeedLabel(audioEffects.speed)}`);
    }
    if (audioEffects.semitones) {
        parts.push(`Nada ${audioEffects.semitones > 0 ? '+' : ''}${audioEffects.semitones}`);
    }
    if (audioEffects.octaveSemitones) {
        parts.push(`Oktaf ${audioEffects.octaveLabel || (audioEffects.octaveSemitones < 0 ? 'Lebih rendah' : 'Lebih tinggi')}`);
    }
    return parts.join(' | ');
}

async function sendNormalSpotifyResponse(bot, targetJid, track, { replyOptions, mentions, audioEffects }) {
    const effectSummary = buildNormalEffectSummary(audioEffects);
    const captionLines = [
        `🎵 *${track.title}*`,
        `👤 ${track.artist}`
    ];
    if (effectSummary) {
        captionLines.push(`🎛️ ${effectSummary}`);
    }
    const caption = captionLines.join('\n');

    const coverBuffer = await resolveNormalCoverImage(track);
    let sentBubble = null;

    if (coverBuffer) {
        sentBubble = await bot.sendMessage(
            targetJid,
            {
                image: coverBuffer,
                caption,
                ...(Array.isArray(mentions) && mentions.length > 0 ? { mentions } : {})
            },
            replyOptions
        );
    } else {
        sentBubble = await bot.sendMessage(
            targetJid,
            {
                text: caption,
                ...(Array.isArray(mentions) && mentions.length > 0 ? { mentions } : {})
            },
            replyOptions
        );
    }

    if (track?.audioBuffer) {
        await bot.sendMessage(
            targetJid,
            {
                audio: track.audioBuffer,
                mimetype: track.audioMimetype || 'audio/ogg; codecs=opus',
                ptt: false
            },
            replyOptions
        );
    } else if (track?.audioError) {
        await bot.sendMessage(
            targetJid,
            {
                text: `Audio tidak dapat dimuat: ${track.audioError}`
            },
            replyOptions
        );
    }

    return sentBubble;
}

async function spotify(bot, from, msg, ctx = {}) {
    const targetJid = from || msg?.key?.remoteJid;
    if (!bot || !targetJid) {
        throw new Error('Parameter bot (sock) dan from (remoteJid) wajib tersedia.');
    }

    const {
        sender = '',
        mentions = [],
        usedPrefix = '.',
        cmd = 'spotify'
    } = ctx || {};

    const userJid = bot?.user?.id || bot?.authState?.creds?.me?.id || '';
    const hasReplyTarget = Boolean(
        msg?.key?.id &&
        msg?.message &&
        Object.keys(msg.message).length > 0
    );

    const replyOptions = hasReplyTarget ? { quoted: msg } : {};
    const { query, isNormal, isHelp, flagError, audioEffects } = extractSpotifyInput(ctx, msg);

    if (isHelp) {
        if (typeof bot.sendMessage === 'function') {
            return bot.sendMessage(
                targetJid,
                { text: buildSpotifyTutorial(usedPrefix, cmd) },
                replyOptions
            );
        }
        return null;
    }

    if (flagError) {
        if (typeof bot.sendMessage === 'function') {
            return bot.sendMessage(
                targetJid,
                { text: `⚠️ ${flagError}\n\nKetik \`${usedPrefix}${cmd} --help\` untuk melihat panduan lengkap.` },
                replyOptions
            );
        }
        return null;
    }

    let track;
    try {
        track = await getTrackWithLyrics(query, {
            withAudio: true,
            withLyrics: !isNormal,
            ...(isNormal
                ? {
                    maxAudioBinaryBytes: 4 * 1024 * 1024,
                    audioEffects
                }
                : {})
        });
    } catch (err) {
        if (typeof bot.sendMessage === 'function') {
            await bot.sendMessage(
                targetJid,
                {
                    text: `Lagu tidak ditemukan atau gagal dimuat: ${err?.message || 'Unknown error'}\nContoh: ${usedPrefix}${cmd} Too Little, Too Late - Laufey`
                },
                replyOptions
            );
            return null;
        }
        throw err;
    }

    if (track.audioError) {
        console.warn('[spotify] Info audio:', track.audioError);
    }

    if (isNormal) {
        return sendNormalSpotifyResponse(bot, targetJid, track, { replyOptions, mentions, audioEffects });
    }

    let html = buildSpotifyHtml({
        title: track.title,
        artist: track.artist,
        coverDataUri: track.coverDataUri,
        audioDataUri: track.audioDataUri,
        lyrics: track.lyrics,
        durationSeconds: track.durationSeconds || 233,
        explicit: track.explicit,
        palette: track.palette
    });

    let audioStrippedForSize = false;
    // Jika total HTML kebetulan sedikit di atas 950 KB, kirim ulang versi tanpa audio embed
    /*if (Buffer.byteLength(html, 'utf8') > MAX_HTML_BYTES) {
        audioStrippedForSize = Boolean(track.audioDataUri);
        console.warn('[spotify] HTML melebihi batas 950 KB, mengirim audio sebagai pesan terpisah.');
        html = buildSpotifyHtml({
            title: track.title,
            artist: track.artist,
            coverDataUri: track.coverDataUri,
            audioDataUri: '',
            lyrics: track.lyrics,
            durationSeconds: track.durationSeconds || 233,
            explicit: track.explicit,
            palette: track.palette
        });
    }*/

    const baileys = await loadBaileys();
    const MB = baileys?.MB || baileys?.MessageBuilder;
    const sendHtmlAppFn = MB?.sendHtmlApp || baileys?.sendHtmlApp;
    const AIRichClass = baileys?.AIRich || MB?.AIRich;
    const htmlSectionFn = baileys?.htmlSection || MB?.htmlSection;
    const fallbackLabel = `${track.title} — ${track.artist}`;
    const hasMentions = Array.isArray(mentions) && mentions.length > 0;

    let sentMsg = null;

    if (typeof sendHtmlAppFn === 'function' && !hasMentions) {
        sentMsg = await sendHtmlAppFn(bot, targetJid, html, {
            title: '',
            label: fallbackLabel,
            trustedSources: [],
            bypassDownload: true,
            ...(hasReplyTarget ? { quoted: msg } : {})
        });
    } else if (AIRichClass && typeof htmlSectionFn === 'function') {
        const rich = new AIRichClass(bot, {
            verification: 'auto'
        });
        if (typeof rich.setTitle === 'function') rich.setTitle('');
        if (typeof rich.addSubmessage === 'function') {
            rich.addSubmessage({ messageType: 2, messageText: fallbackLabel });
        }
        if (hasMentions && typeof rich.setContextInfo === 'function') {
            rich.setContextInfo({ mentionedJid: mentions });
        }
        rich.addSection(htmlSectionFn(html, { trustedSources: [] }));

        sentMsg = await rich.send(targetJid, {
            ...(hasReplyTarget ? { quoted: msg } : {}),
            bypassDownload: true
        });
    } else if (typeof baileys?.sendInlineWebUI === 'function') {
        sentMsg = await baileys.sendInlineWebUI(bot, targetJid, html, fallbackLabel, {
            ...(hasReplyTarget ? { quoted: msg } : {}),
            botJid: DEFAULT_BOT_JID
        });
    } else {
        const generateWAMessageFromContent =
            baileys?.generateWAMessageFromContent || baileys?.default?.generateWAMessageFromContent;

        if (typeof generateWAMessageFromContent !== 'function') {
            throw new Error('generateWAMessageFromContent tidak ditemukan di library Baileys.');
        }

        const responseId = crypto.randomUUID();
        const botResponseId = crypto.randomUUID();

        const unifiedResponsePayload = {
            response_id: responseId,
            sections: [
                {
                    view_model: {
                        __typename: 'GenAISingleLayoutViewModel',
                        primitive: {
                            __typename: 'GenAIaeacdsnwHtmlPrimitive',
                            payload: html,
                            trusted_sources: []
                        }
                    }
                }
            ]
        };

        const encodedUnifiedData = Buffer.from(
            stringifyEscapedJson(unifiedResponsePayload),
            'utf8'
        ).toString('base64');

        const replyContextInfo = hasReplyTarget
            ? {
                stanzaId: msg.key.id,
                participant: msg.key.participant || sender || (msg.key.fromMe ? userJid : targetJid),
                quotedMessage: msg.message,
                ...(msg.key.remoteJid && msg.key.remoteJid !== targetJid
                    ? { remoteJid: msg.key.remoteJid }
                    : {})
            }
            : {};

        const messageContent = {
            messageContextInfo: {
                deviceListMetadata: {},
                deviceListMetadataVersion: 2,
                botMetadata: {
                    messageDisclaimerText: '',
                    botResponseId
                }
            },
            botForwardedMessage: {
                message: {
                    richResponseMessage: {
                        messageType: 1,
                        submessages: [{ messageType: 2, messageText: fallbackLabel }],
                        unifiedResponse: { data: encodedUnifiedData },
                        contextInfo: {
                            forwardingScore: 1,
                            isForwarded: true,
                            forwardedAiBotMessageInfo: { botJid: DEFAULT_BOT_JID },
                            forwardOrigin: 4,
                            ...replyContextInfo,
                            ...(hasMentions ? { mentionedJid: mentions } : {})
                        }
                    }
                }
            }
        };

        const waMsg = await Promise.resolve(
            generateWAMessageFromContent(targetJid, messageContent, { userJid })
        );

        if (!waMsg?.message?.botForwardedMessage) {
            throw new Error('WAProto Baileys tidak mendukung botForwardedMessage.');
        }

        await bot.relayMessage(targetJid, waMsg.message, {
            messageId: waMsg.key.id,
            additionalNodes: BIZ_INTERACTIVE_NODES
        });

        const editContent = {
            botForwardedMessage: {
                message: {
                    protocolMessage: {
                        key: { remoteJid: targetJid, fromMe: true, id: waMsg.key.id },
                        type: 14,
                        editedMessage: waMsg.message
                    }
                }
            }
        };

        const editMsg = await Promise.resolve(
            generateWAMessageFromContent(targetJid, editContent, { userJid })
        );

        if (editMsg?.message?.botForwardedMessage) {
            await bot.relayMessage(targetJid, editMsg.message, {
                messageId: editMsg.key.id,
                additionalNodes: BIZ_INTERACTIVE_NODES
            });
        }

        sentMsg = waMsg;
    }

    if ((SEND_AUDIO_FALLBACK || ctx?.withAudio || audioStrippedForSize || !track.audioDataUri) && track.audioBuffer && typeof bot.sendMessage === 'function') {
        await bot.sendMessage(
            targetJid,
            {
                audio: track.audioBuffer,
                mimetype: track.audioMimetype || 'audio/ogg; codecs=opus',
                ptt: false
            },
            replyOptions
        );
    }

    return sentMsg;
}

spotify.spotify = spotify;
spotify.buildSpotifyHtml = buildSpotifyHtml;
spotify.parseFlagsAndQuery = parseFlagsAndQuery;
spotify.buildSpotifyTutorial = buildSpotifyTutorial;
module.exports = spotify;
