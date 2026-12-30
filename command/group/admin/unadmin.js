const { changeGroupAdminRole } = require("../../../helper/groupPermission");

module.exports = async function unAdminGroup(bot, from, msg, ctx = {}) {
    return changeGroupAdminRole(bot, from, msg, ctx, "demote");
};
