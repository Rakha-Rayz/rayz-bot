let baileysPromise = null;

async function getBaileys() {
    if (!baileysPromise) {
        for (const pkg of ['@rexxhayanasi/elaina-baileys']) {
            try {
                baileysPromise = Promise.resolve(require(pkg));
                break;
            } catch {
                try {
                    baileysPromise = await import(pkg);
                    break;
                } catch {}
            }
        }
        if (!baileysPromise) baileysPromise = Promise.resolve({});
    }
    return baileysPromise;
}

const DEFAULT_PALETTE = {
    top: '#31454f',
    mid: '#1f2b31',
    bottom: '#121212',
    accent: '#1ed760'
};

function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;

    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r:
                h = (g - b) / d + (g < b ? 6 : 0);
                break;
            case g:
                h = (b - r) / d + 2;
                break;
            case b:
                h = (r - g) / d + 4;
                break;
        }
        h /= 6;
    }

    return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

function buildSpotifyPaletteFromRgb(r, g, b) {
    const [h, s] = rgbToHsl(r, g, b);
    const satTop = s < 8 ? 6 : Math.min(58, Math.max(24, Math.round(s * 0.88)));
    const satMid = s < 8 ? 5 : Math.max(18, Math.round(satTop * 0.85));
    const satBot = s < 8 ? 4 : Math.max(10, Math.round(satTop * 0.55));

    return {
        top: `hsl(${h}, ${satTop}%, 28%)`,
        mid: `hsl(${h}, ${satMid}%, 17%)`,
        bottom: `hsl(${h}, ${satBot}%, 8%)`,
        accent: '#1ed760'
    };
}

function extractPaletteFromRgba(rgbaBuffer) {
    if (!rgbaBuffer || rgbaBuffer.length < 4) return DEFAULT_PALETTE;

    const buckets = new Map();
    const totalPixels = Math.floor(rgbaBuffer.length / 4);
    const step = Math.max(1, Math.floor(totalPixels / 1200));

    for (let i = 0; i < totalPixels; i += step) {
        const idx = i * 4;
        const r = rgbaBuffer[idx];
        const g = rgbaBuffer[idx + 1];
        const b = rgbaBuffer[idx + 2];
        const a = rgbaBuffer[idx + 3];
        if (a < 128) continue;

        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        if (luma < 18 || luma > 238) continue;

        const [, s] = rgbToHsl(r, g, b);
        const key = `${r >> 4}_${g >> 4}_${b >> 4}`;
        const weight = 1 + (s / 35);

        const prev = buckets.get(key) || { rSum: 0, gSum: 0, bSum: 0, weight: 0 };
        prev.rSum += r * weight;
        prev.gSum += g * weight;
        prev.bSum += b * weight;
        prev.weight += weight;
        buckets.set(key, prev);
    }

    if (buckets.size === 0) return DEFAULT_PALETTE;

    let best = null;
    for (const bucket of buckets.values()) {
        if (!best || bucket.weight > best.weight) best = bucket;
    }

    const r = Math.round(best.rSum / best.weight);
    const g = Math.round(best.gSum / best.weight);
    const b = Math.round(best.bSum / best.weight);

    return buildSpotifyPaletteFromRgb(r, g, b);
}

function createPlaceholderCover(title = 'MUSIC') {
    const label = String(title).slice(0, 18).replace(/[<>&"']/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
        <defs>
            <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#334d5c"/>
                <stop offset="100%" stop-color="#141e24"/>
            </linearGradient>
        </defs>
        <rect width="320" height="320" fill="url(#g)"/>
        <circle cx="160" cy="140" r="46" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="5"/>
        <circle cx="160" cy="140" r="12" fill="rgba(255,255,255,0.65)"/>
        <text x="160" y="226" font-family="sans-serif" font-size="18" font-weight="700" fill="#ffffff" text-anchor="middle">${label}</text>
    </svg>`;
    return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

async function tryLoadJimp() {
    try {
        const baileys = await getBaileys();
        if (typeof baileys?.getImageProcessingLibrary === 'function') {
            const lib = await baileys.getImageProcessingLibrary();
            if (lib?.jimp?.Jimp) return lib.jimp.Jimp;
        }
    } catch {}

    try {
        const mod = require('jimp');
        return mod?.Jimp || mod?.default?.Jimp || mod?.default || mod || null;
    } catch {
        try {
            const mod = await import('jimp');
            return mod?.Jimp || mod?.default?.Jimp || mod?.default || null;
        } catch {
            return null;
        }
    }
}

async function resizeWithNapiCanvas(rawBuffer, size = 240) {
    try {
        const { createCanvas, loadImage } = require('@napi-rs/canvas');
        const image = await loadImage(rawBuffer);
        const canvas = createCanvas(size, size);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0, size, size);
        const imgData = ctx.getImageData(0, 0, size, size);
        const palette = extractPaletteFromRgba(imgData.data);
        const finalBuffer = canvas.toBuffer('image/jpeg', 72);
        return { finalBuffer, finalMime: 'image/jpeg', palette };
    } catch {
        return null;
    }
}

async function fetchCoverAndPalette(thumbnailUrl, title = '') {
    if (!thumbnailUrl) {
        return {
            coverDataUri: createPlaceholderCover(title),
            palette: DEFAULT_PALETTE
        };
    }

    try {
        const res = await fetch(thumbnailUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36'
            },
            signal: AbortSignal.timeout(10000)
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const contentType = res.headers.get('content-type') || 'image/jpeg';
        const rawBuffer = Buffer.from(await res.arrayBuffer());
        if (!rawBuffer.length) throw new Error('Empty image buffer');

        let finalBuffer = rawBuffer;
        let finalMime = contentType.includes('png') ? 'image/png' : 'image/jpeg';
        let palette = DEFAULT_PALETTE;

        const canvasResult = await resizeWithNapiCanvas(rawBuffer, 240);
        if (canvasResult?.finalBuffer?.length) {
            finalBuffer = canvasResult.finalBuffer;
            finalMime = canvasResult.finalMime;
            palette = canvasResult.palette;
        } else {
            const JimpClass = await tryLoadJimp();
            if (JimpClass && typeof JimpClass.read === 'function') {
                try {
                    const img = await JimpClass.read(rawBuffer);
                    if (typeof img.resize === 'function') {
                        try {
                            img.resize({ w: 240, h: 240 });
                        } catch {
                            img.resize(240, 240);
                        }
                    }

                    if (img.bitmap?.data) {
                        palette = extractPaletteFromRgba(img.bitmap.data);
                    }

                    if (typeof img.getBuffer === 'function') {
                        finalBuffer = await img.getBuffer('image/jpeg', { quality: 70 });
                        finalMime = 'image/jpeg';
                    }
                } catch {}
            }
        }

        return {
            coverDataUri: `data:${finalMime};base64,${finalBuffer.toString('base64')}`,
            palette
        };
    } catch {
        return {
            coverDataUri: createPlaceholderCover(title),
            palette: DEFAULT_PALETTE
        };
    }
}

module.exports = {
    fetchCoverAndPalette,
    extractPaletteFromRgba,
    buildSpotifyPaletteFromRgb
};
