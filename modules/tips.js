const chalk = require("chalk");

const TIPS_LIST = [
    "Jika kamu tidak ingin memasukan nomor lagi/menggunakan panel kamu bisa ubah 'global.botNumber' di baris 7 setting.js",
    "Jika kamu ingin kode pairing nya sesuai keinginan kamu, kamu bisa masukan kode sendiri 8 karakter tanpa spasi dan huruf besar semua di baris 8 setting.js",
];

function tips() {
    const message = TIPS_LIST[Math.floor(Math.random() * TIPS_LIST.length)];
    console.log(chalk.yellow(`Tips: ${message}`));
}

module.exports = tips;