const chalk = require("chalk");

function randomBold(text) {
    const colors = [
        chalk.redBright,
        chalk.greenBright,
        chalk.yellowBright,
        chalk.blueBright,
        chalk.magentaBright,
        chalk.cyanBright,
    ];
    const pickColor = colors[Math.floor(Math.random() * colors.length)];
    return pickColor.bold(text);
}

module.exports = {
    randomBold,
};
