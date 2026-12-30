const { Downloader } = require("@tobyg74/tiktok-api-dl");

async function downloadTikTok(url) {
    const response = await Downloader(url, {
        version: "v2"
    });

    if (response.status !== "success" || !response.result) {
        throw new Error(response.message || "Gagal mengambil data TikTok.");
    }

    const data = response.result;

    if (data.type !== "video") {
        throw new Error("Link ini bukan video TikTok. Untuk sekarang Rayz hanya mendukung video.");
    }

    const videoUrl =
        data.video?.playAddr?.[0] ||
        data.direct;

    if (!videoUrl) {
        throw new Error("URL video tidak ditemukan dari respons TikTok.");
    }

    const result = await fetch(videoUrl, {
        signal: AbortSignal.timeout(60_000)
    });

    if (!result.ok) {
        throw new Error(`Gagal mengambil file video: HTTP ${result.status}`);
    }

    const buffer = Buffer.from(await result.arrayBuffer());

    if (!buffer.length) {
        throw new Error("File video kosong.");
    }

    return {
        buffer,
        caption: data.desc || "TikTok Downloader",
        author: data.author?.nickname || "Unknown",
        statistics: data.statistics || {},
        type: data.type
    };
}

module.exports = {
    downloadTikTok
};