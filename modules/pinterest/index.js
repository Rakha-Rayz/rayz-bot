const fs = require("fs");
const path = require("path");
const { createTempDir, cleanupFiles } = require("../tempFile");

const FETCH_TIMEOUT_MS = 60000;

function fetchWithTimeout(url, options = {}) {
    const signal =
        typeof AbortSignal?.timeout === "function"
            ? AbortSignal.timeout(FETCH_TIMEOUT_MS)
            : undefined;
    return fetch(url, { ...options, ...(signal ? { signal } : {}) });
}

module.exports = async function downloadPinterest(keyword, maxImages = 1) {
    const q = String(keyword).trim();
    const folderName = createTempDir("rayz_pin");

    console.log(`[Pinterest] Mencari gambar untuk: "${q}"...`);

    const userAgent =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    const sourceUrl = `/search/pins/?q=${encodeURIComponent(q)}`;

    try {
        const initRes = await fetchWithTimeout(
            `https://id.pinterest.com${sourceUrl}`,
            {
                headers: {
                    "User-Agent": userAgent,
                    "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
                },
            },
        );

        const origin = new URL(initRes.url).origin;

        const rawCookies = initRes.headers.getSetCookie
            ? initRes.headers.getSetCookie()
            : [initRes.headers.get("set-cookie")].filter(Boolean);
        const cookieHeader = rawCookies
            .map((c) => c.split(";")[0])
            .join("; ");

        const csrfMatch = cookieHeader.match(/csrftoken=([^;]+)/);
        const csrfToken = csrfMatch ? csrfMatch[1] : "";

        const html = await initRes.text();
        const appVerMatch = html.match(/"appVersion":"([^"]+)"/);
        const appVersion = appVerMatch ? appVerMatch[1] : "";

        const params = new URLSearchParams({
            source_url: sourceUrl,
            data: JSON.stringify({
                options: {
                    query: q,
                    scope: "pins",
                    page_size: Math.min(Math.max(maxImages, 1), 10),
                },
                context: {},
            }),
            _: Date.now().toString(),
        });

        const apiUrl = `${origin}/resource/BaseSearchResource/get/?${params.toString()}`;

        const res = await fetchWithTimeout(apiUrl, {
            headers: {
                "User-Agent": userAgent,
                Accept: "application/json, text/javascript, */*; q=0.01",
                "X-Requested-With": "XMLHttpRequest",
                "X-Pinterest-AppState": "active",
                "X-Pinterest-PWS-Handler": "www/search/[scope].js",
                "X-Pinterest-Source-Url": sourceUrl,
                ...(appVersion && { "X-APP-VERSION": appVersion }),
                ...(csrfToken && { "X-CSRFToken": csrfToken }),
                Referer: `${origin}/`,
                Cookie: cookieHeader,
            },
        });

        const rawText = await res.text();
        if (!res.ok) {
            throw new Error(
                `HTTP ${res.status} dari Pinterest: ${rawText.slice(0, 300)}`,
            );
        }

        let json;
        try {
            json = JSON.parse(rawText);
        } catch {
            throw new Error(
                `Respon Pinterest bukan JSON valid: ${rawText.slice(0, 200)}`,
            );
        }

        const results = json?.resource_response?.data?.results || [];

        const imageUrls = [];
        for (const item of results) {
            if (!item || item.type === "story" || !item.images) continue;
            const url =
                item.images.orig?.url ||
                item.images["736x"]?.url ||
                item.images["474x"]?.url;
            if (url) imageUrls.push(url);
            if (imageUrls.length >= maxImages) break;
        }

        if (imageUrls.length === 0) {
            cleanupFiles(folderName);
            console.log(`[Pinterest] Tidak ada gambar untuk "${q}".`);
            return [];
        }

        const savedFiles = [];

        for (let i = 0; i < imageUrls.length; i++) {
            const imgUrl = imageUrls[i];
            try {
                const imgRes = await fetchWithTimeout(imgUrl, {
                    headers: {
                        "User-Agent": userAgent,
                        Referer: `${origin}/`,
                    },
                });
                if (!imgRes.ok) throw new Error(`HTTP ${imgRes.status}`);

                const buffer = Buffer.from(await imgRes.arrayBuffer());
                const ext = path.extname(new URL(imgUrl).pathname) || ".jpg";
                const filePath = path.join(folderName, `image_${i + 1}${ext}`);

                fs.writeFileSync(filePath, buffer);
                savedFiles.push(filePath);
            } catch (err) {
                console.error(
                    `[Pinterest] Gagal unduh gambar ${i + 1}:`,
                    err.message,
                );
            }
        }

        if (savedFiles.length === 0) {
            cleanupFiles(folderName);
        }

        return savedFiles;
    } catch (err) {
        cleanupFiles(folderName);
        throw err;
    }
};
