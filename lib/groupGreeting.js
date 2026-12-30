const chalk = require("chalk");
const { isJidGroup } = require("@rexxhayanasi/elaina-baileys");
const {
    normalizeJid,
    isSameJid,
    isSameIdentity,
    pickMentionJid,
    extractJidNumber,
} = require("./jid");

async function resolveUserIdentity(
    bot,
    rawData,
    fallbackPn = null,
    groupParticipants = [],
    contactStore = null,
) {
    const rawId =
        typeof rawData === "string"
            ? rawData
            : rawData?.id || rawData?.jid || rawData?.lid || null;

    let id = normalizeJid(rawId);
    let lid = normalizeJid(
        (typeof rawData === "object" ? rawData?.lid : null) ||
            (id?.endsWith("@lid") ? id : null),
    );
    let phoneNumber = normalizeJid(
        (typeof rawData === "object" ? rawData?.phoneNumber : null) ||
            fallbackPn ||
            (id?.endsWith("@s.whatsapp.net") ? id : null),
    );
    let name =
        typeof rawData === "object"
            ? rawData?.name || rawData?.notify || rawData?.verifiedName || null
            : null;

    if (!id) {
        id = phoneNumber || lid;
    }

    if ((!lid || !phoneNumber || !name) && Array.isArray(groupParticipants)) {
        const matched = groupParticipants.find((member) => {
            const candidates = [member?.id, member?.lid, member?.phoneNumber];
            return candidates.some(
                (c) =>
                    isSameJid(c, id) ||
                    isSameJid(c, lid) ||
                    isSameJid(c, phoneNumber),
            );
        });

        if (matched) {
            if (!lid && matched.lid) lid = normalizeJid(matched.lid);
            if (!lid && matched.id?.endsWith("@lid")) {
                lid = normalizeJid(matched.id);
            }
            if (!phoneNumber && matched.phoneNumber) {
                phoneNumber = normalizeJid(matched.phoneNumber);
            }
            if (!phoneNumber && matched.id?.endsWith("@s.whatsapp.net")) {
                phoneNumber = normalizeJid(matched.id);
            }
            if (!name) {
                name =
                    matched.name ||
                    matched.notify ||
                    matched.verifiedName ||
                    null;
            }
        }
    }

    if ((!lid || !phoneNumber) && typeof bot.findUserId === "function") {
        const lookupJid = id || phoneNumber || lid;
        if (lookupJid) {
            try {
                const resolved = await bot.findUserId(lookupJid);
                if (
                    !phoneNumber &&
                    resolved?.phoneNumber &&
                    resolved.phoneNumber.endsWith("@s.whatsapp.net")
                ) {
                    phoneNumber = normalizeJid(resolved.phoneNumber);
                }
                if (!lid && resolved?.lid && resolved.lid.endsWith("@lid")) {
                    lid = normalizeJid(resolved.lid);
                }
            } catch {
                // Abaikan jika mapping belum tersedia
            }
        }
    }

    if (contactStore) {
        if (!name) {
            name = contactStore.getContactName([id, phoneNumber, lid]);
        } else {
            contactStore.saveContactName([id, phoneNumber, lid], name);
        }
    }

    return { id, lid, phoneNumber, name };
}

async function getProfilePicture(bot, identity) {
    const candidates = [
        ...new Set(
            [identity?.id, identity?.phoneNumber, identity?.lid].filter(
                Boolean,
            ),
        ),
    ];

    for (const jid of candidates) {
        let timer;
        try {
            const url = await Promise.race([
                bot.profilePictureUrl(jid, "image"),
                new Promise((_, reject) => {
                    timer = setTimeout(
                        () => reject(new Error("PP timeout")),
                        3500,
                    );
                }),
            ]);
            if (url) return { url };
        } catch {
            // Lanjut ke kandidat berikutnya / abaikan jika privasi terkunci
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    return null;
}

async function sendGroupGreeting(
    bot,
    groupJid,
    targetIdentity,
    actorIdentity,
    { isWelcome, reason, isLidGroup },
) {
    const targetMentionJid = pickMentionJid(targetIdentity, isLidGroup);
    if (!targetMentionJid) return;

    const targetMention = `@${extractJidNumber(targetMentionJid)}`;
    const displayName = targetIdentity.name || targetMention;

    const isSelfAction =
        !actorIdentity || isSameIdentity(actorIdentity, targetIdentity);

    let actorMentionJid = null;
    let actorMention = null;

    if (!isSelfAction) {
        actorMentionJid = pickMentionJid(actorIdentity, isLidGroup);
        if (actorMentionJid) {
            actorMention = `@${extractJidNumber(actorMentionJid)}`;
        }
    }

    let keterangan = "";
    if (isWelcome) {
        const joinedByLink =
            reason === "invite" || isSelfAction || !actorMention;
        keterangan = joinedByLink
            ? `${targetMention} baru aja gabung lewat tautan undangan.`
            : `${targetMention} baru aja diundang masuk oleh ${actorMention}.`;
    } else {
        const leftBySelf = isSelfAction || !actorMention;
        keterangan = leftBySelf
            ? `${targetMention} memilih keluar dari grup.`
            : `${targetMention} baru aja dikeluarkan oleh ${actorMention}.`;
    }

    const text = isWelcome
        ? `Halo ${targetMention}, selamat datang di grup! 👋\nKenalin nih, ${displayName}. Semoga betah ya, jangan lupa baca deskripsi grup biar makin akrab.\n\n📌 ${keterangan}`
        : `Dadah ${targetMention}, sampai ketemu lagi ya! 👋\n\n📌 ${keterangan}`;

    const mentions = [
        ...new Set([targetMentionJid, actorMentionJid].filter(Boolean)),
    ];

    const profilePicture = await getProfilePicture(bot, targetIdentity);

    const message = profilePicture
        ? {
              image: profilePicture,
              caption: text,
              mentions,
          }
        : {
              text,
              mentions,
          };

    if (isWelcome) {
        message.footer = global.botName || "Rayz Bot";
        message.buttons = [
            {
                text: "Mulai",
                id: "#menu",
            },
        ];
    }

    try {
        await bot.sendMessage(groupJid, message);
    } catch (err) {
        console.log(
            chalk.yellow(
                "Gagal kirim greeting dengan foto/tombol, mencoba fallback...",
            ),
            err?.message || err,
        );

        try {
            if (isWelcome) {
                await bot.sendMessage(groupJid, {
                    text,
                    footer: global.botName || "Rayz Bot",
                    buttons: [
                        {
                            text: "Mulai",
                            id: "#menu",
                        },
                    ],
                    mentions,
                });
                return;
            }
        } catch {
            // Lanjut ke fallback teks biasa
        }

        await bot.sendMessage(groupJid, {
            text,
            mentions,
        });
    }
}

async function handleGroupParticipantsUpdate(
    bot,
    update,
    { welcomeGroups, farewellGroups, contactStore },
) {
    const {
        id: groupJid,
        author,
        authorPn,
        participants = [],
        action,
        reason,
    } = update || {};

    if (!groupJid || !isJidGroup(groupJid)) return;

    const isWelcome = action === "add";
    const isFarewell = action === "remove";

    if (!isWelcome && !isFarewell) return;

    const allowedGroups = isWelcome ? welcomeGroups : farewellGroups;

    if (!allowedGroups.includes(groupJid)) {
        console.log(
            chalk.yellow(
                `[Group Event] Aksi "${action}" di grup ${groupJid} dilewati karena belum terdaftar di ${isWelcome ? "welcomeGroups" : "farewellGroups"}.`,
            ),
        );
        return;
    }

    let metadata = null;
    try {
        metadata = await bot.groupMetadata(groupJid);
    } catch {
        metadata = null;
    }

    const groupParticipants = metadata?.participants || [];
    const isLidGroup = metadata?.addressingMode === "lid";

    const botIdentity = {
        id: normalizeJid(bot.user?.id),
        lid: normalizeJid(bot.user?.lid),
        phoneNumber: normalizeJid(
            bot.user?.id?.endsWith("@s.whatsapp.net") ? bot.user.id : null,
        ),
    };

    const actorIdentity =
        author || authorPn
            ? await resolveUserIdentity(
                  bot,
                  author || authorPn,
                  authorPn,
                  groupParticipants,
                  contactStore,
              )
            : null;

    for (const participantData of participants) {
        const targetIdentity = await resolveUserIdentity(
            bot,
            participantData,
            null,
            groupParticipants,
            contactStore,
        );

        if (
            !targetIdentity.id &&
            !targetIdentity.phoneNumber &&
            !targetIdentity.lid
        ) {
            continue;
        }

        if (isSameIdentity(botIdentity, targetIdentity)) {
            continue;
        }

        try {
            await sendGroupGreeting(
                bot,
                groupJid,
                targetIdentity,
                actorIdentity,
                {
                    isWelcome,
                    reason,
                    isLidGroup,
                },
            );
        } catch (err) {
            console.log(chalk.red("Gagal mengirim welcome/farewell:", err));
        }
    }
}

module.exports = {
    resolveUserIdentity,
    getProfilePicture,
    sendGroupGreeting,
    handleGroupParticipantsUpdate,
};
