const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { innerTubeRequest } = require('./client');

function runCommand(bin, args, timeoutMs = 45000) {
    return new Promise((resolve, reject) => {
        const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        let stdout = '';
        let stderr = '';
        let timedOut = false;

        const timer = setTimeout(() => {
            timedOut = true;
            try { child.kill('SIGKILL'); } catch {}
            reject(new Error(`${bin} timeout`));
        }, timeoutMs);

        child.stdout.on('data', (d) => { stdout += d.toString(); });
        child.stderr.on('data', (d) => { stderr += d.toString(); });
        child.on('error', (err) => {
            clearTimeout(timer);
            reject(err);
        });
        child.on('close', (code) => {
            clearTimeout(timer);
            if (timedOut) return;
            if (code === 0) resolve({ stdout, stderr });
            else reject(new Error(`${bin} exit ${code}: ${stderr.slice(-250)}`));
        });
    });
}

async function downloadWithYtDlp(videoId, tmpDir) {
    const outTemplate = path.join(tmpDir, 'raw.%(ext)s');
    const url = `https://www.youtube.com/watch?v=${videoId}`;

    await runCommand('yt-dlp', [
        '-f', 'bestaudio[ext=m4a]/bestaudio/best',
        '--no-playlist',
        '--no-warnings',
        '-o', outTemplate,
        url
    ], 60000);

    const files = fs.readdirSync(tmpDir).filter((f) => f.startsWith('raw.'));
    if (!files.length) throw new Error('yt-dlp tidak menghasilkan file audio.');
    return path.join(tmpDir, files[0]);
}

async function downloadWithYtdlCore(videoId, tmpDir) {
    let mod = null;
    try {
        mod = require('@distube/ytdl-core');
    } catch {
        try {
            mod = await import('@distube/ytdl-core');
        } catch {
            throw new Error('@distube/ytdl-core tidak terpasang');
        }
    }

    const Ytdl = mod?.Ytdl || mod?.default?.Ytdl;
    if (!Ytdl) throw new Error('Class Ytdl tidak ditemukan');

    const yt = new Ytdl();
    const info = await yt.getInfo(`https://www.youtube.com/watch?v=${videoId}`);
    const stream = yt.download(info, {
        quality: mod?.Quality?.LowestAudio ?? 'lowestaudio',
        filter: { hasAudio: true, hasVideo: false }
    });

    const outPath = path.join(tmpDir, 'raw.webm');
    await new Promise((resolve, reject) => {
        const ws = fs.createWriteStream(outPath);
        stream.on('error', reject);
        ws.on('error', reject);
        ws.on('finish', resolve);
        stream.pipe(ws);
    });

    return outPath;
}

function pickBestAudioFormat(formats = []) {
    const audioOnly = formats.filter(
        (f) => f?.url && String(f.mimeType || '').startsWith('audio/')
    );
    if (!audioOnly.length) return null;

    const good = audioOnly
        .filter((f) => (f.bitrate || 0) >= 96000 && (f.bitrate || 0) <= 192000)
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    if (good.length) return good[0];

    return audioOnly.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
}

async function fetchInnerTubeAndroidPlayer(videoId) {
    const clients = [
        {
            clientName: 'ANDROID',
            clientVersion: '19.44.38',
            androidSdkVersion: 34,
            userAgent: 'com.google.android.youtube/19.44.38 (Linux; U; Android 14) gzip'
        },
        {
            clientName: 'IOS',
            clientVersion: '19.45.4',
            deviceModel: 'iPhone16,2',
            userAgent: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X)'
        }
    ];

    for (const client of clients) {
        try {
            const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'User-Agent': client.userAgent
                },
                body: JSON.stringify({
                    context: {
                        client: {
                            clientName: client.clientName,
                            clientVersion: client.clientVersion,
                            ...(client.androidSdkVersion ? { androidSdkVersion: client.androidSdkVersion } : {}),
                            ...(client.deviceModel ? { deviceModel: client.deviceModel } : {}),
                            hl: 'id',
                            gl: 'ID'
                        }
                    },
                    videoId,
                    contentCheckOk: true,
                    racyCheckOk: true
                }),
                signal: AbortSignal.timeout(12000)
            });

            if (!res.ok) continue;
            const data = await res.json();
            const adaptive = data?.streamingData?.adaptiveFormats || [];
            const formats = data?.streamingData?.formats || [];
            const picked = pickBestAudioFormat([...adaptive, ...formats]);

            if (picked?.url) {
                return { picked, userAgent: client.userAgent };
            }
        } catch {}
    }

    return null;
}

async function downloadWithInnerTube(videoId, tmpDir) {
    let picked = null;
    let streamUserAgent = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36';

    const directClientResult = await fetchInnerTubeAndroidPlayer(videoId);
    if (directClientResult) {
        picked = directClientResult.picked;
        streamUserAgent = directClientResult.userAgent;
    } else {
        const data = await innerTubeRequest('player', {
            videoId,
            contentCheckOk: true,
            racyCheckOk: true
        });

        const adaptive = data?.streamingData?.adaptiveFormats || [];
        const formats = data?.streamingData?.formats || [];
        picked = pickBestAudioFormat([...adaptive, ...formats]);
    }

    if (!picked?.url) throw new Error('InnerTube tidak mengembalikan stream audio langsung');

    const res = await fetch(picked.url, {
        headers: { 'User-Agent': streamUserAgent },
        signal: AbortSignal.timeout(30000)
    });
    if (!res.ok) throw new Error(`Stream HTTP ${res.status}`);

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1024) throw new Error('Stream audio kosong / terblokir');

    const ext = String(picked.mimeType || '').includes('mp4') ? 'm4a' : 'webm';
    const outPath = path.join(tmpDir, `raw.${ext}`);
    fs.writeFileSync(outPath, buf);
    return outPath;
}

function buildAtempoChain(factor) {
    const stages = [];
    let rem = Number(factor) || 1;
    while (rem < 0.5) {
        stages.push('atempo=0.5');
        rem /= 0.5;
    }
    while (rem > 2.0) {
        stages.push('atempo=2.0');
        rem /= 2.0;
    }
    if (Math.abs(rem - 1.0) > 0.001) {
        stages.push(`atempo=${rem.toFixed(5)}`);
    }
    return stages;
}

function buildAudioEffectFilter(audioEffects = {}) {
    const speed = Math.min(1.25, Math.max(0.5, Number(audioEffects.speed) || 1));
    const semitones = Math.min(6, Math.max(-8, Number(audioEffects.semitones) || 0));
    const octaveSemitones = Number(audioEffects.octaveSemitones) || 0;
    const totalSemitones = semitones + octaveSemitones;

    if (totalSemitones === 0 && Math.abs(speed - 1) < 0.001) {
        return null;
    }

    const filters = [];
    const pitchFactor = Math.pow(2, totalSemitones / 12);

    if (totalSemitones !== 0) {
        const targetRate = Math.round(48000 * pitchFactor);
        filters.push(`asetrate=${targetRate}`, 'aresample=48000');
    }

    const tempoCorrection = speed / pitchFactor;
    filters.push(...buildAtempoChain(tempoCorrection));

    return filters.length ? filters.join(',') : null;
}

async function compressToOpusOgg(inputPath, tmpDir, durationSeconds, maxBinaryBytes, audioEffects = null) {
    const speed = Math.min(1.25, Math.max(0.5, Number(audioEffects?.speed) || 1));
    const dur = Math.max(20, (Number(durationSeconds) || 210) / speed);
    const isHighQualityMode = maxBinaryBytes >= 1024 * 1024;
    const outPath = path.join(tmpDir, 'compressed.ogg');

    const maxKbps = isHighQualityMode ? 128 : 48;
    const minKbps = isHighQualityMode ? 64 : 16;
    let kbps = Math.floor((maxBinaryBytes * 8) / dur / 1000);
    kbps = Math.max(minKbps, Math.min(maxKbps, kbps));

    const af = buildAudioEffectFilter(audioEffects || {});
    const baseArgs = [
        '-y',
        '-i', inputPath,
        '-vn',
        '-map', '0:a:0',
        ...(af ? ['-af', af] : []),
        '-ac', isHighQualityMode ? '2' : '1',
        '-ar', '48000',
        '-c:a', 'libopus'
    ];

    await runCommand('ffmpeg', [
        ...baseArgs,
        '-b:a', `${kbps}k`,
        '-vbr', 'on',
        '-application', 'audio',
        outPath
    ], 45000);

    let buf = fs.readFileSync(outPath);

    if (buf.length > maxBinaryBytes && kbps > minKbps) {
        const retryKbps = Math.max(minKbps, Math.floor(kbps * (maxBinaryBytes / buf.length) * 0.88));
        await runCommand('ffmpeg', [
            ...baseArgs,
            '-b:a', `${retryKbps}k`,
            '-vbr', 'off',
            outPath
        ], 45000);
        buf = fs.readFileSync(outPath);
    }

    return {
        buffer: buf,
        mimetype: 'audio/ogg; codecs=opus',
        dataUri: `data:audio/ogg;codecs=opus;base64,${buf.toString('base64')}`
    };
}

/**
 * Mengunduh audio YouTube Music dan mengompres ke Opus OGG agar muat di dalam HTML < 1 MB
 */
async function getTrackAudio(videoId, { durationSeconds = 210, maxBinaryBytes = 480 * 1024, audioEffects = null } = {}) {
    if (!videoId) {
        return { audioDataUri: '', audioBuffer: null, mimetype: '', error: 'videoId kosong' };
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rayz-ytm-'));
    try {
        let rawPath = null;
        const errors = [];

        for (const fn of [downloadWithYtDlp, downloadWithYtdlCore, downloadWithInnerTube]) {
            try {
                rawPath = await fn(videoId, tmpDir);
                if (rawPath && fs.existsSync(rawPath) && fs.statSync(rawPath).size > 1024) break;
                rawPath = null;
            } catch (e) {
                errors.push(e.message);
            }
        }

        if (!rawPath) {
            return {
                audioDataUri: '',
                audioBuffer: null,
                mimetype: '',
                error: errors.join(' | ')
            };
        }

        const rawBuf = fs.readFileSync(rawPath);

        try {
            const opus = await compressToOpusOgg(rawPath, tmpDir, durationSeconds, maxBinaryBytes, audioEffects);
            return {
                audioDataUri: opus.buffer.length <= maxBinaryBytes ? opus.dataUri : '',
                audioBuffer: opus.buffer,
                mimetype: opus.mimetype,
                error: opus.buffer.length > maxBinaryBytes ? 'Ukuran audio melebihi batas HTML embed, dikirim sebagai pesan terpisah' : null
            };
        } catch (ffErr) {
            const rawMime = rawPath.endsWith('.m4a') ? 'audio/mp4' : 'audio/webm';
            return {
                audioDataUri: rawBuf.length <= maxBinaryBytes
                    ? `data:${rawMime};base64,${rawBuf.toString('base64')}`
                    : '',
                audioBuffer: rawBuf,
                mimetype: rawMime,
                error: `ffmpeg error: ${ffErr.message}`
            };
        }
    } finally {
        try {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {}
    }
}

module.exports = {
    getTrackAudio,
    buildAudioEffectFilter
};
