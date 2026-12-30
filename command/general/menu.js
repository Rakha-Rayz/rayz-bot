const fs = require("fs");
const path = require("path");
const listCommand = require("../../database/command.json");

const menuImageCache = new Map();

function getMenuImage(name) {
    if (menuImageCache.has(name)) {
        return menuImageCache.get(name);
    }

    const imgPath = path.join(__dirname, `../../database/image/menu/${name}.png`);
    if (!fs.existsSync(imgPath)) {
        return null;
    }

    const buffer = fs.readFileSync(imgPath);
    menuImageCache.set(name, buffer);
    return buffer;
}

function createCommandRows(commands) {
    return Object.values(commands || {}).map((cmd) => ({
        header: "",
        title: cmd.name,
        description: cmd.desc,
        id: cmd.id,
    }));
}

module.exports = async function menu(bot, from, msg, { args = [] } = {}) {
    const subCmd =
        (Array.isArray(args) ? args[0] : args)
            ?.toString()
            .trim()
            .toLowerCase() || null;

    const featuredRows = [
        {
            header: "",
            title: "🔊 Sticker Audio",
            description: "Mengubah video menjadi Sticker Audio",
            id: "#sa",
        },
    ];

    const sendList = async (image, caption, footer, title, rows) => {
        const payload = {
            ...(image ? { image, caption } : { text: caption }),
            footer,
            buttons: [
                {
                    text: title,
                    sections: [
                        {
                            title: "🔥 Fitur Unggulan",
                            rows: featuredRows,
                        },
                        {
                            title: footer,
                            rows,
                        },
                    ],
                },
            ],
        };
        await bot.sendMessage(from, payload, { quoted: msg });
    };

    if (subCmd === "general") {
        await sendList(
            getMenuImage("general"),
            "Ini dia daftar perintah di kategori *General* 👇",
            "🌐 Menu General",
            "Pilih Perintah",
            createCommandRows(listCommand.general),
        );
    } else if (subCmd === "tool") {
        await sendList(
            getMenuImage("tool"),
            "Nih, perintah Tool yang siap dipakai 🛠️",
            "⚒️ Menu Tool",
            "Pilih Perintah",
            createCommandRows(listCommand.tool),
        );
    } else if (subCmd === "admin") {
        await sendList(
            getMenuImage("admin"),
            "Berikut perintah khusus buat Admin Grup🛡️",
            "👨🏻‍💻 Menu Admin",
            "Pilih Perintah",
            createCommandRows(listCommand.admin),
        );
    } else if (subCmd === null) {
        const image = getMenuImage("menu");
        const caption = "Mau lihat fitur apa nih? Pilih kategori menu di bawah ya! 👇";
        await bot.sendMessage(
            from,
            {
                ...(image ? { image, caption } : { text: caption }),
                footer: "Rayz Bot",
                buttons: [
                    {
                        text: "Daftar Kategori Menu",
                        sections: [
                            {
                                title: "🔥 Fitur Unggulan",
                                rows: featuredRows,
                            },
                            {
                                title: "Kategori Menu",
                                rows: [
                                    {
                                        header: "",
                                        title: "🌐 Menu General",
                                        description:
                                            "Perintah umum dan informasi bot.",
                                        id: "#menu general",
                                    },
                                    {
                                        header: "",
                                        title: "⚒️ Menu Tool",
                                        description:
                                            "Alat pembuat stiker dan pengunduh media.",
                                        id: "#menu tool",
                                    },
                                    {
                                        header: "",
                                        title: "👨🏻‍💻 Menu Admin",
                                        description:
                                            "Perintah pengelolaan khusus admin grup.",
                                        id: "#menu admin",
                                    },
                                ],
                            },
                        ],
                    },
                ],
            },
            { quoted: msg },
        );
    } else {
        const image = getMenuImage("notFound");
        const caption = `Hmm, kategori "${subCmd}" belum ada nih. Coba pilih yang tersedia aja: *general*, *tool*, atau *admin* 🔍`;
        await bot.sendMessage(
            from,
            {
                ...(image ? { image, caption } : { text: caption }),
                footer: "Menu Tidak Ditemukan",
                buttons: [
                    {
                        text: "💡 Saran",
                        id: "#saran",
                    },
                    {
                        text: "📋 Menu Utama",
                        id: "#menu",
                    },
                ],
            },
            { quoted: msg },
        );
    }
};
