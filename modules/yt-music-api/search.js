const { getYTMusicClient, innerTubeRequest } = require('./client');

function formatDuration(totalSeconds = 0) {
    const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const hours = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const remSecs = sec % 60;
    if (hours > 0) {
        return `${hours}:${String(mins).padStart(2, '0')}:${String(remSecs).padStart(2, '0')}`;
    }
    return `${mins}:${String(remSecs).padStart(2, '0')}`;
}

function parseDurationText(text = '') {
    if (typeof text === 'number' && Number.isFinite(text)) return Math.max(0, Math.floor(text));
    const parts = String(text)
        .trim()
        .split(':')
        .map((n) => parseInt(n, 10))
        .filter((n) => !Number.isNaN(n));

    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
}

function upgradeThumbnailUrl(url = '', size = 544) {
    if (!url) return '';
    if (url.includes('googleusercontent.com') || url.includes('ggpht.com')) {
        if (/=w\d+-h\d+[^/]*$/i.test(url)) {
            return url.replace(/=w\d+-h\d+[^/]*$/i, `=w${size}-h${size}-l90-rj`);
        }
        if (/=s\d+[^/]*$/i.test(url)) {
            return url.replace(/=s\d+[^/]*$/i, `=w${size}-h${size}-l90-rj`);
        }
    }
    return url;
}

function pickBestThumbnail(thumbnails = []) {
    if (!Array.isArray(thumbnails) || thumbnails.length === 0) return '';
    const sorted = [...thumbnails].sort((a, b) => (b?.width || 0) - (a?.width || 0));
    return upgradeThumbnailUrl(sorted[0]?.url || '', 544);
}

function normalizeYtMusicSong(item) {
    if (!item) return null;
    const artistsList = Array.isArray(item.artists) && item.artists.length > 0
        ? item.artists.map((a) => a?.name).filter(Boolean)
        : (item.artist?.name ? [item.artist.name] : []);

    const durationSeconds = parseDurationText(item.duration);
    const thumbnailUrl = pickBestThumbnail(item.thumbnails);

    return {
        videoId: item.videoId || '',
        title: item.name || item.title || 'Unknown Title',
        artist: artistsList.join(', ') || 'Unknown Artist',
        artists: artistsList,
        album: item.album?.name || null,
        durationSeconds,
        durationFormatted: formatDuration(durationSeconds),
        explicit: Boolean(item.explicit ?? item.isExplicit),
        thumbnailUrl
    };
}

function findRenderers(node, targetKey, out = []) {
    if (!node || typeof node !== 'object') return out;
    if (Array.isArray(node)) {
        for (const item of node) findRenderers(item, targetKey, out);
        return out;
    }
    if (node[targetKey]) out.push(node[targetKey]);
    for (const val of Object.values(node)) {
        if (val && typeof val === 'object') findRenderers(val, targetKey, out);
    }
    return out;
}

async function searchSongFallback(query) {
    const data = await innerTubeRequest('search', {
        query,
        params: 'EgWKAQIIAWoKEAMQBBAJEAoQBQ=='
    });

    const items = findRenderers(data, 'musicResponsiveListItemRenderer');
    for (const item of items) {
        const videoId =
            item?.playlistItemData?.videoId ||
            item?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId;

        if (!videoId) continue;

        const cols = item.flexColumns || [];
        const title = cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.map((r) => r.text).join('') || '';
        const metaRuns = cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];

        const artistParts = [];
        let durationSeconds = 0;

        for (const run of metaRuns) {
            const t = (run?.text || '').trim();
            if (!t || t === '•' || t === 'Song' || t === 'Video') continue;
            if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(t)) {
                durationSeconds = parseDurationText(t);
            } else if (run?.navigationEndpoint?.browseEndpoint?.browseId?.startsWith('UC') || artistParts.length === 0) {
                artistParts.push(t);
            }
        }

        const badges = JSON.stringify(item.badges || []);
        const explicit = badges.includes('EXPLICIT');
        const thumbs = item?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];

        return {
            videoId,
            title: title || query,
            artist: artistParts.join(', ') || 'Unknown Artist',
            artists: artistParts,
            album: null,
            durationSeconds,
            durationFormatted: formatDuration(durationSeconds),
            explicit,
            thumbnailUrl: pickBestThumbnail(thumbs)
        };
    }
    return null;
}

async function searchSong(query, options = {}) {
    if (!query || !String(query).trim()) {
        throw new Error('Query pencarian lagu kosong.');
    }

    const ytmusic = await getYTMusicClient(options);
    let track = null;

    if (ytmusic) {
        try {
            const songs = await ytmusic.searchSongs(query);
            if (Array.isArray(songs) && songs.length > 0) {
                track = normalizeYtMusicSong(songs[0]);
            }
        } catch {}

        if (!track) {
            try {
                const mixed = await ytmusic.search(query);
                const candidate = Array.isArray(mixed)
                    ? mixed.find((r) => r?.type === 'SONG' || r?.type === 'VIDEO') || mixed[0]
                    : null;
                if (candidate?.videoId) {
                    track = normalizeYtMusicSong(candidate);
                }
            } catch {}
        }

        if (track && track.videoId && (!track.durationSeconds || !track.thumbnailUrl)) {
            try {
                const full = await ytmusic.getSong(track.videoId);
                if (full) {
                    if (!track.durationSeconds && full.duration) {
                        track.durationSeconds = parseDurationText(full.duration);
                        track.durationFormatted = formatDuration(track.durationSeconds);
                    }
                    if (!track.thumbnailUrl && Array.isArray(full.thumbnails)) {
                        track.thumbnailUrl = pickBestThumbnail(full.thumbnails);
                    }
                }
            } catch {}
        }
    }

    if (!track) {
        track = await searchSongFallback(query);
    }

    if (!track) {
        throw new Error(`Lagu "${query}" tidak ditemukan di YouTube Music.`);
    }

    return track;
}

module.exports = {
    searchSong,
    formatDuration,
    parseDurationText,
    upgradeThumbnailUrl
};
