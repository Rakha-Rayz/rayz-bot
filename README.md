# Rayz Bot

Bot WhatsApp berbasis Node.js (`@rexxhayanasi/elaina-baileys`) yang dilengkapi **Localhost Web Management Dashboard** (React + Node.js) dengan desain *Dark Liquid Glass*, sistem logging terstruktur real-time, manajemen sesi WhatsApp, dan integrasi GitHub.

---

## 1. Gambaran Umum

Rayz Bot dirancang untuk berjalan ringan di lingkungan desktop Linux maupun **Termux (Android)**. Seluruh pengelolaan bot—mulai dari menjalankan/menghentikan proses, memantau live log, mengatur konfigurasi, hingga melakukan *git push* ke repository GitHub—dapat dilakukan langsung melalui browser di `http://localhost:3000`.

## 2. Fitur Utama

- **Perintah WhatsApp Lengkap**: Pembuat stiker (gambar, video, *brat*, *smeme*, *sticker audio* bersuara), pencari gambar Pinterest, manajemen admin grup, mode publik/pribadi (`selfmode`), dan sapaan otomatis anggota grup (*welcome/farewell*).
- **Pesan Natural & Ekspresif**: Seluruh respon WhatsApp menggunakan bahasa Indonesia sehari-hari yang ramah, kontekstual, dan tidak kaku.
- **Web Management Dashboard (`localhost`)**:
  - Proteksi akses menggunakan kunci akses (*session cookie* `HttpOnly`).
  - **Overview & Runtime**: Status koneksi WhatsApp, nomor akun, *uptime* bot, total command, versi Node.js, deteksi Termux, dan penggunaan memori.
  - **Bot Control**: Start, Stop, Restart (*Rerun*), Login/Logout/Relogin sesi WhatsApp, serta pembaruan versi (`package.json` & `changelog.md`).
  - **Live Log Streaming (SSE)**: Streaming log real-time persisten tanpa polling agresif, lengkap dengan *Pause/Resume*, *Auto-scroll*, *Clear View*, pencarian, filter level, dan salin log.
  - **GitHub Integration**: Inisialisasi Git, manajemen remote & branch, `git add`, `commit`, dan `git push` aman menggunakan `child_process.spawn`.
  - **Settings**: Editor `setting.js` dan pembaruan kunci akses dashboard.

## 3. Persyaratan Sistem

- **Node.js** v18+ dan **npm**
- **FFmpeg** dan **FFprobe** (wajib untuk perintah stiker, *brat*, *smeme*, dan *sticker audio*)
- **Git** (opsional, diperlukan untuk fitur GitHub Management)
- Koneksi internet aktif untuk autentikasi WhatsApp dan pengambilan media

## 4. Instalasi

1. Clone repository atau ekstrak project:
   ```bash
   git clone https://github.com/Rakha-Rayz/Rayz-Bot.git
   cd Rayz-Bot
   ```
2. Pasang dependensi backend & bot:
   ```bash
   npm install
   ```
3. Pasang dependensi dan bangun frontend React:
   ```bash
   cd frontend
   npm install
   npm run build
   cd ..
   ```

## 5. Konfigurasi (`setting.js`)

Pengaturan utama bot berada di `setting.js` (dapat juga diubah melalui tab **Settings** di dashboard):

```js
global.owner = ["6282364412575"];
global.admin = [];
global.author = "Rakha";
global.botName = "Rayz";
global.prefix = [".", "#", "!", "/"];
global.usePairingCode = true;
global.botNumber = "6285363322014";
global.pairingCode = null; // Opsional: tepat 8 karakter
```

## 6. Autentikasi WhatsApp

Rayz Bot mendukung dua metode autentikasi:
- **Pairing Code** (`global.usePairingCode = true`): Pastikan `global.botNumber` terisi nomor WhatsApp bot (format `628xxx`). Kode pairing 8 karakter akan muncul di terminal maupun di halaman **Bot Control** pada dashboard.
- **QR Code** (`global.usePairingCode = false`): Payload QR tersedia di log terminal maupun halaman **Bot Control**.

Untuk mengganti nomor atau menghapus sesi yang tersimpan di folder `session/`, gunakan tombol **Logout** atau **Relogin** di halaman **Bot Control**.

## 7. Menjalankan Bot Secara Langsung (Tanpa Dashboard)

```bash
npm start
```

## 8. Menjalankan Web Dashboard (Direkomendasikan)

```bash
npm run dashboard
```

- Server dashboard hanya mendengarkan pada `127.0.0.1` (default port `3000`; otomatis mencari port berikutnya jika `3000` sedang dipakai, atau atur via `PORT` / `RAYZ_PORT`).
- Pada saat pertama kali dijalankan, server akan mencetak **Kunci Akses Dashboard** di terminal (atau gunakan variabel lingkungan `RAYZ_DASHBOARD_KEY` sebelum menjalankan server).
- Buka `http://localhost:3000` di browser dan masukkan kunci akses tersebut.

Untuk mode pengembangan frontend React (Vite dev server di port `5173` dengan proxy ke `:3000`):
```bash
npm run dashboard
# Di terminal lain:
cd frontend && npm run dev
```

## 9. Fitur Dashboard

- **Dashboard**: Ringkasan status koneksi WhatsApp, *uptime*, total command, informasi runtime/Termux, kontrol cepat Start/Stop/Restart, dan tampilan live log ringkas.
- **Bot Control**: Kontrol proses penuh (**Start**, **Stop**, **Restart**), manajemen sesi WhatsApp (**Login**, **Relogin**, **Logout**), tampilan kode pairing/QR, serta formulir **Update Versi & Changelog** (`package.json` + `changelog.md`).
- **Logs**: Penampil log lengkap dengan pilihan sumber (`events.jsonl`, `log.log`, `raw.log`, `error.log`, `warn.log`, `info.log`), filter level (`ALL`, `INFO`, `WARN`, `ERROR`, `SYSTEM`), pencarian teks, *Pause/Resume*, *Copy*, *Clear View*, dan indikator koneksi SSE (`Connected` / `Reconnecting` / `Disconnected`).
- **GitHub**: Cek status Git, inisialisasi repository & remote `origin` (`https://github.com/Rakha-Rayz/Rayz-Bot.git`), sinkronisasi/checkout/buat branch, daftar file berubah & *staged*, `git add .`, `git commit`, dan `git push`.
- **Settings**: Mengubah seluruh parameter `setting.js` serta mengganti kunci akses dashboard.

## 10. Sistem Logging

Seluruh output bot dicatat melalui `lib/logger.js` ke folder `.log/`:
- `.log/events.jsonl` — Log terstruktur JSON Lines dengan ID monotonik untuk streaming SSE tanpa duplikasi.
- `.log/log.log` — Seluruh log terformat.
- `.log/info.log`, `.log/warn.log`, `.log/error.log` — Log terpisah berdasarkan level.
- `.log/raw.log` — Output mentah `stdout`/`stderr` proses bot.

Backend `dashboard/logService.js` membaca penambahan byte baru secara inkremental menggunakan `fs.watch` dengan fallback pemeriksaan ukuran file setiap 1 detik agar tetap andal di Termux/Android.

## 11. Integrasi GitHub

Halaman **GitHub** menjalankan perintah `git` melalui `child_process.spawn` (berbasis argumen, tanpa shell injection, dan dengan `GIT_TERMINAL_PROMPT=0`):
- Tidak pernah menjalankan `git reset --hard` atau `git push --force` secara otomatis.
- Tidak menyimpan token/password di dalam kode sumber; autentikasi menggunakan *Git credential helper* sistem Anda.
- Mencegah commit kosong apabila belum ada file yang di-*stage*.

## 12. Struktur Project

```
rayz/
├── index.js                 # Entry point bot WhatsApp & lifecycle socket
├── command.js               # Router command & pelacakan total command
├── setting.js               # Konfigurasi bot (owner, prefix, nomor, dll.)
├── package.json             # Dependensi & script npm (start, dashboard)
├── changelog.md             # Riwayat versi bot
├── command/                 # Implementasi command (general, tool, owner, group/admin, proto)
├── database/                # Data JSON lokal, font, dan aset menu
├── helper/                  # Helper izin grup, admin, owner, dan bot
├── lib/                     # Logger terpadu, botState, greeting, contactStore, jid
├── modules/                 # Utilitas media (ffmpeg, exif, tempFile, pinterest, access)
├── dashboard/               # Backend Web Dashboard (Node.js HTTP + SSE)
│   ├── server.js            # HTTP server localhost, routing API, SSE stream
│   ├── authService.js       # Autentikasi dashboard (scrypt + HttpOnly cookie)
│   ├── botManager.js        # Manajemen proses bot, session WA, update versi
│   ├── logService.js        # Pembaca multi-log & watcher inkremental
│   ├── configService.js     # Validasi & pembaruan setting.js
│   └── gitService.js        # Integrasi Git & GitHub
└── frontend/                # Frontend React + Vite (Dark Liquid Glass)
    ├── index.html
    ├── vite.config.js
    └── src/
        ├── App.jsx
        ├── styles/liquid-glass.css
        ├── hooks/
        └── components/
```

## 13. Daftar Perintah WhatsApp

| Kategori | Perintah | Fungsi |
| :--- | :--- | :--- |
| General | `menu [general\|tool\|admin]` | Menampilkan daftar menu bot |
| General | `ping` | Mengecek status dan kecepatan respon bot |
| General | `saran <teks>` | Mengirim masukan/saran ke `database/saran.txt` |
| General | `id` | Menampilkan JID dan LID pengirim |
| Tool | `s` / `stic` / `sticker` | Mengubah gambar atau video (maks 10d) menjadi stiker |
| Tool | `brat <teks>` | Membuat stiker teks bergaya *brat* |
| Tool | `smeme <atas> \| <bawah>` | Membuat stiker meme dari gambar |
| Tool | `sa` / `stickeraudio` | Mengubah video bersuara menjadi stiker animasi bersuara |
| Tool | `pin <kata kunci> [jumlah]` | Mencari dan mengunduh gambar dari Pinterest |
| Admin Grup | `open` / `close` | Membuka atau menutup pengiriman pesan grup |
| Admin Grup | `admin` / `unadmin` | Mengangkat atau menurunkan admin grup |
| Admin Grup | `rename <nama>` / `redesk <teks>` | Mengubah nama atau deskripsi grup |
| Admin Grup | `newicon` / `icon` | Mengubah foto profil grup |
| Admin Grup | `del` | Menghapus pesan yang dibalas |
| Owner | `selfmode <on\|off\|status>` | Mengatur akses publik atau khusus owner/bot |

## 14. Troubleshooting

- **Dashboard menampilkan "Build frontend React belum ditemukan"**: Jalankan `cd frontend && npm install && npm run build`.
- **Gagal membuat stiker / `ffmpeg` error**: Pastikan `ffmpeg` dan `ffprobe` sudah terpasang (`pkg install ffmpeg` di Termux atau `apt install ffmpeg` di Linux).
- **Git Push gagal karena autentikasi**: Pastikan kredensial GitHub Anda sudah dikonfigurasi pada sistem (`git config --global credential.helper store` atau SSH/PAT melalui Git credential manager).
- **Lupa kunci akses dashboard**: Hapus `.log/dashboard-auth.json`, lalu jalankan ulang `npm run dashboard` untuk membuat kunci akses baru di terminal.

## 15. Lisensi

ISC License — Lihat `package.json`.