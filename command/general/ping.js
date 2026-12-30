const baileys = require("@rexxhayanasi/elaina-baileys");
const { version, author } = require("../../package.json");
const { replyText } = require("../../modules/messageHelper");

const AIRich = baileys?.AIRich || baileys?.MB?.AIRich;

function getUptime() {
    const uptime = process.uptime();
    const hours = Math.floor(uptime / 3600);
    const minutes = Math.floor((uptime % 3600) / 60);
    const seconds = Math.floor(uptime % 60);
    return `${hours}j ${minutes}m ${seconds}d`;
}

module.exports = async function ping(bot, from, msg) {
    try {
        const start = process.hrtime.bigint();

        const now = new Date();
        const tanggal = now.toLocaleDateString("id-ID", {
            day: "2-digit",
            month: "long",
            year: "numeric",
        });
        const jam = now.toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        });

        const end = process.hrtime.bigint();
        const speedMs = Number(end - start) / 1_000_000;

        const rows = [
            ["Informasi", "Nilai"],
            ["Nama", global.botName || "Rayz"],
            ["Pengembang", String(global.author || author)],
            ["Waktu Aktif", getUptime()],
            ["Versi", version],
            ["Tanggal", tanggal],
            ["Waktu", jam],
            ["Kecepatan", `${speedMs.toFixed(2)} ms`],
        ];

        if (typeof AIRich === "function") {
            const rich = new AIRich(bot)
                .setTitle("Info Performa Rayz Bot")
                .addText(
                    "## Cek Kondisi Rayz\nIni dia kondisi server dan performa bot saat ini:",
                )
                .addTable(rows)
                .setFooter("Makasih udah setia pakai Rayz Bot! ⚡");

            await rich.send(from, { quoted: msg });
        } else {
            const text = [
                "*Cek Kondisi Rayz*",
                "Ini dia kondisi server dan performa bot saat ini:",
                "",
                ...rows.slice(1).map(([k, v]) => `• *${k}:* ${v}`),
                "",
                "_Makasih udah setia pakai Rayz Bot! ⚡_",
            ].join("\n");

            await replyText(bot, from, msg, text);
        }
    } catch (err) {
        console.error("[PING ERROR]", err);
        await replyText(
            bot,
            from,
            msg,
            "Waduh, ada kendala pas ngecek status bot. Coba lagi sebentar ya! ⚠️",
        ).catch(() => {});
    }
};
