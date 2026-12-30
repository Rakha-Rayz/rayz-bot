// <--- General Command ---->
const ping = require("./general/ping");
const menu = require("./general/menu");
const saran = require("./general/saran");

// <--- Tool Command ---->
const sticker = require("./tool/sticker");
const brat = require("./tool/brat");
const smeme = require("./tool/smeme");
const stickeraudio = require("./tool/stickeraudio");
const pin = require("./tool/pin");
const tt = require("./tool/tt");
const capcut = require("./tool/capcut");

// <--- Proto Command ---->
const web = require("./proto/web");

// <---- Admin Group ----->
const admin = require("./group/admin/admin");
const close = require("./group/admin/close");
const del = require("./group/admin/del");
const newicon = require("./group/admin/newicon");
const open = require("./group/admin/open");
const redesk = require("./group/admin/redesk");
const rename = require("./group/admin/rename");
const unAdmin = require("./group/admin/unadmin");

// <--- Owner Command ---->
const selfmode = require("./owner/selfmode");

// <----- Fun Command ----->
const spotify = require("./fun/spotify")

module.exports = {
    ping,
    menu,
    saran,
    sticker,
    brat,
    smeme,
    stickeraudio,
    pin,
    tt,
    capcut,
    web,
    admin,
    close,
    del,
    newicon,
    open,
    redesk,
    rename,
    unAdmin,
    selfmode,
    spotify
};