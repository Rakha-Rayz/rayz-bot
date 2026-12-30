const fs = require("fs");
const { GlobalFonts } = require("@napi-rs/canvas");

function registerFont(fontPath, familyName, fallbackFamily = "sans-serif") {
    if (fs.existsSync(fontPath)) {
        GlobalFonts.registerFromPath(fontPath, familyName);
        return familyName;
    }
    return fallbackFamily;
}

module.exports = {
    registerFont,
};
