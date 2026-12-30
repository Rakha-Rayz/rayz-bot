const { getYTMusicClient, innerTubeRequest } = require('./client');

function normalizeTimedLyrics(raw = []) {
    if (!Array.isArray(raw)) return [];
    const result = [];

    for (const item of raw) {
        if (!item) continue;
        const text = String(item.text ?? item.lyricLine ?? item.line ?? '').trim();
        if (!text) continue;

        const startRaw = item.startTime ?? item.startTimeMs ?? item.cueRange?.startTimeMilliseconds ?? 0;
        const endRaw = item.endTime ?? item.endTimeMs ?? item.cueRange?.endTimeMilliseconds ?? 0;

        const timeMs = Number(startRaw) || 0;
        const endTimeMs = Number(endRaw) || (timeMs + 4000);

        result.push({ timeMs, endTimeMs, text });
    }

    return result.sort((a, b) => a.timeMs - b.timeMs);
}

function parseLrcText(lrc = '') {
    const timed = [];
    const lines = String(lrc).split(/\r?\n/);

    for (const line of lines) {
        const match = line.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
        if (!match) continue;
        const min = parseInt(match[1], 10);
        const sec = parseInt(match[2], 10);
        const msStr = (match[3] || '0').padEnd(3, '0').slice(0, 3);
        const ms = parseInt(msStr, 10);
        const text = (match[4] || '').trim();
        if (!text) continue;
        timed.push({
            timeMs: min * 60000 + sec * 1000 + ms,
            text
        });
    }

    for (let i = 0; i < timed.length; i++) {
        timed[i].endTimeMs = timed[i + 1] ? timed[i + 1].timeMs : timed[i].timeMs + 4000;
    }

    return timed;
}

async function fetchLyricsInnerTube(videoId) {
    if (!videoId) return { timed: [], lines: [] };
    try {
        const nextData = await innerTubeRequest('next', { videoId });
        const tabs = nextData?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs || [];

        let browseId = null;
        for (const tab of tabs) {
            const bid = tab?.tabRenderer?.endpoint?.browseEndpoint?.browseId;
            if (typeof bid === 'string' && bid.startsWith('MPLYt')) {
                browseId = bid;
                break;
            }
        }

        if (!browseId) return { timed: [], lines: [] };

        const browseData = await innerTubeRequest('browse', { browseId });
        const sectionContents = browseData?.contents?.sectionListRenderer?.contents || [];

        let timed = [];
        let lines = [];

        for (const section of sectionContents) {
            const timedData = section?.timedLyricsRenderer?.timedLyricsData;
            if (Array.isArray(timedData) && timedData.length > 0) {
                timed = normalizeTimedLyrics(timedData);
                lines = timed.map((t) => t.text);
            }

            const descRuns = section?.musicDescriptionShelfRenderer?.description?.runs;
            if (Array.isArray(descRuns) && lines.length === 0) {
                const rawText = descRuns.map((r) => r.text || '').join('');
                lines = rawText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
            }
        }

        return { timed, lines };
    } catch {
        return { timed: [], lines: [] };
    }
}

async function fetchLyricsLrcLib({ title, artist, durationSeconds }) {
    if (!title) return { timed: [], lines: [] };
    try {
        const primaryArtist = String(artist || '').split(',')[0].trim();
        const params = new URLSearchParams({
            track_name: title,
            ...(primaryArtist ? { artist_name: primaryArtist } : {}),
            ...(durationSeconds > 0 ? { duration: String(Math.round(durationSeconds)) } : {})
        });

        let res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
            signal: AbortSignal.timeout(7000)
        });

        let item = res.ok ? await res.json() : null;

        if (!item || (!item.syncedLyrics && !item.plainLyrics)) {
            const searchParams = new URLSearchParams({
                q: `${title} ${primaryArtist}`.trim()
            });
            res = await fetch(`https://lrclib.net/api/search?${searchParams.toString()}`, {
                signal: AbortSignal.timeout(7000)
            });
            if (res.ok) {
                const list = await res.json();
                if (Array.isArray(list) && list.length > 0) {
                    item = list.find((x) => x.syncedLyrics) || list[0];
                }
            }
        }

        if (!item) return { timed: [], lines: [] };

        const timed = item.syncedLyrics ? parseLrcText(item.syncedLyrics) : [];
        const lines = timed.length > 0
            ? timed.map((t) => t.text)
            : String(item.plainLyrics || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

        return { timed, lines };
    } catch {
        return { timed: [], lines: [] };
    }
}

async function getSongLyrics(videoId, trackInfo = {}) {
    const ytmusic = await getYTMusicClient();
    let timed = [];
    let lines = [];
    let source = 'none';

    if (ytmusic && videoId) {
        try {
            if (typeof ytmusic.getTimedLyrics === 'function') {
                const rawTimed = await ytmusic.getTimedLyrics(videoId);
                timed = normalizeTimedLyrics(rawTimed);
                if (timed.length > 0) {
                    lines = timed.map((t) => t.text);
                    source = 'ytmusic-timed';
                }
            }
        } catch {}

        if (lines.length === 0) {
            try {
                const plain = await ytmusic.getLyrics(videoId);
                if (Array.isArray(plain) && plain.length > 0) {
                    lines = plain.map((s) => String(s).trim()).filter(Boolean);
                    source = 'ytmusic-plain';
                }
            } catch {}
        }
    }

    if (timed.length === 0 && lines.length === 0 && videoId) {
        const inner = await fetchLyricsInnerTube(videoId);
        if (inner.timed.length > 0) {
            timed = inner.timed;
            lines = inner.lines;
            source = 'innertube-timed';
        } else if (inner.lines.length > 0) {
            lines = inner.lines;
            source = 'innertube-plain';
        }
    }

    if (timed.length === 0) {
        const lrc = await fetchLyricsLrcLib(trackInfo);
        if (lrc.timed.length > 0) {
            timed = lrc.timed;
            if (lines.length === 0) lines = lrc.lines;
            source = source === 'none' ? 'lrclib-timed' : `${source}+lrclib`;
        } else if (lines.length === 0 && lrc.lines.length > 0) {
            lines = lrc.lines;
            source = 'lrclib-plain';
        }
    }

    return { timed, lines, source };
}

module.exports = {
    getSongLyrics
};
