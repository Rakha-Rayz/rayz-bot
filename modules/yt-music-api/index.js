const { getYTMusicClient, innerTubeRequest } = require('./client');
const { searchSong, formatDuration, parseDurationText, upgradeThumbnailUrl } = require('./search');
const { getSongLyrics } = require('./lyrics');
const { fetchCoverAndPalette, extractPaletteFromRgba, buildSpotifyPaletteFromRgb } = require('./media');
const { getTrackAudio } = require('./audio');

async function getTrackWithLyrics(query, options = {}) {
    const track = await searchSong(query, options);
    const includeAudio = options.withAudio !== false;
    const includeLyrics = options.withLyrics !== false;

    const [lyrics, media, audio] = await Promise.all([
        includeLyrics
            ? getSongLyrics(track.videoId, {
                title: track.title,
                artist: track.artist,
                durationSeconds: track.durationSeconds
            })
            : Promise.resolve({ timed: [], lines: [] }),
        fetchCoverAndPalette(track.thumbnailUrl, track.title),
        includeAudio
            ? getTrackAudio(track.videoId, {
                durationSeconds: track.durationSeconds,
                maxBinaryBytes: options.maxAudioBinaryBytes || 480 * 1024,
                audioEffects: options.audioEffects || null
            })
            : Promise.resolve({ audioDataUri: '', audioBuffer: null, mimetype: '', error: null })
    ]);

    return {
        ...track,
        lyrics,
        coverDataUri: media.coverDataUri,
        palette: media.palette,
        audioDataUri: audio.audioDataUri,
        audioBuffer: audio.audioBuffer,
        audioMimetype: audio.mimetype || audio.audioMimetype || '',
        audioError: audio.error
    };
}

module.exports = {
    getTrackWithLyrics,
    getTrackAudio,
    getYTMusicClient,
    innerTubeRequest,
    searchSong,
    getSongLyrics,
    fetchCoverAndPalette,
    extractPaletteFromRgba,
    buildSpotifyPaletteFromRgb,
    formatDuration,
    parseDurationText,
    upgradeThumbnailUrl
};
