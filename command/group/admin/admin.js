const { changeGroupAdminRole } = require("../../../helper/groupPermission");

module.exports = async function adminGroup(bot, from, msg, ctx = {}) {
    return changeGroupAdminRole(bot, from, msg, ctx, "promote");
};
