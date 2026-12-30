let ytMusicInstancePromise = null;
let cachedConfigPromise = null;

const DEFAULT_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9,id;q=0.8'
};

async function loadYtMusicModule() {
    try {
        return require('ytmusic-api');
    } catch {
        return import('ytmusic-api');
    }
}

async function getYTMusicClient(options = {}) {
    if (!ytMusicInstancePromise) {
        ytMusicInstancePromise = (async () => {
            try {
                const mod = await loadYtMusicModule();
                const YTMusic = mod?.default?.default || mod?.default || mod;
                const ytmusic = new YTMusic();
                await ytmusic.initialize({
                    GL: options.gl || 'ID',
                    HL: options.hl || 'en',
                    ...(options.cookies ? { cookies: options.cookies } : {})
                });
                return ytmusic;
            } catch {
                ytMusicInstancePromise = null;
                return null;
            }
        })();
    }
    return ytMusicInstancePromise;
}

async function getInnerTubeConfig() {
    if (!cachedConfigPromise) {
        cachedConfigPromise = (async () => {
            try {
                const res = await fetch('https://music.youtube.com/', {
                    headers: DEFAULT_HEADERS,
                    signal: AbortSignal.timeout(10000)
                });
                const html = await res.text();
                const apiKeyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
                const versionMatch = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
                const visitorMatch = html.match(/"VISITOR_DATA":"([^"]+)"/);

                return {
                    apiKey: apiKeyMatch?.[1] || '',
                    clientVersion: versionMatch?.[1] || '1.20260531.05.00',
                    visitorData: visitorMatch?.[1] || ''
                };
            } catch {
                cachedConfigPromise = null;
                return {
                    apiKey: '',
                    clientVersion: '1.20260531.05.00',
                    visitorData: ''
                };
            }
        })();
    }
    return cachedConfigPromise;
}

async function innerTubeRequest(endpoint, body = {}, { gl = 'ID', hl = 'en' } = {}) {
    const cfg = await getInnerTubeConfig();
    const query = cfg.apiKey ? `?key=${encodeURIComponent(cfg.apiKey)}&prettyPrint=false` : '?prettyPrint=false';
    const url = `https://music.youtube.com/youtubei/v1/${endpoint}${query}`;

    const headers = {
        ...DEFAULT_HEADERS,
        'Content-Type': 'application/json',
        'Origin': 'https://music.youtube.com',
        'Referer': 'https://music.youtube.com/',
        'X-YouTube-Client-Name': '67',
        'X-YouTube-Client-Version': cfg.clientVersion
    };

    if (cfg.visitorData) {
        headers['X-Goog-Visitor-Id'] = cfg.visitorData;
    }

    const payload = {
        context: {
            client: {
                clientName: 'WEB_REMIX',
                clientVersion: cfg.clientVersion,
                hl,
                gl,
                ...(cfg.visitorData ? { visitorData: cfg.visitorData } : {})
            }
        },
        ...body
    };

    const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(12000)
    });

    if (!res.ok) {
        throw new Error(`InnerTube ${endpoint} HTTP ${res.status}`);
    }

    return res.json();
}

module.exports = {
    getYTMusicClient,
    innerTubeRequest
};
