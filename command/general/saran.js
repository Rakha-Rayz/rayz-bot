const fs = require("fs");
const path = require("path");
const { replyText } = require("../../modules/messageHelper");

const saranPath = path.join(__dirname, "../../database/saran.txt");

module.exports = async function saran(
    bot,
    from,
    msg,
    { args = [], text = "", usedPrefix = ".", cmd = "saran" } = {},
) {
    try {
        const isiSaran = (
            text ||
            (Array.isArray(args) ? args.join(" ") : args) ||
            ""
        ).trim();

        if (!isiSaran) {
            return await replyText(
                bot,
                from,
                msg,
                `Sarannya masih kosong nih! ✍️\n\nKetik: ${usedPrefix}${cmd} <isi saran>\nContoh: ${usedPrefix}${cmd} Tambahin fitur download audio dong`,
            );
        }

        const sender = msg.key.participant || msg.key.remoteJid || "-";
        const senderName = msg.pushName || sender.split("@")[0] || "Tanpa Nama";
        const waktu = new Date().toLocaleString("id-ID", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        });

        const entry = `[${waktu}] ${senderName} (${sender}): ${isiSaran}\n`;

        await fs.promises.mkdir(path.dirname(saranPath), { recursive: true });
        await fs.promises.appendFile(saranPath, entry, "utf8");

        await replyText(
            bot,
            from,
            msg,
            "Makasih banyak ya! Saran kamu udah masuk ke catatan kami. 💡",
        );
    } catch (err) {
        console.error("[SARAN ERROR]", err);
        await replyText(
            bot,
            from,
            msg,
            "Maaf, gagal nyimpen saran nih karena ada gangguan di server. Coba lagi nanti ya! ⚠️",
        );
    }
};