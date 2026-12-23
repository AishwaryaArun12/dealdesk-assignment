const Role = require('../models/Role');
const User = require('../models/User');

function emitToUser(io, userId, payload) {
    if (!io || !userId) return;
    io.to(String(userId)).emit('system_notification', payload);
}

/**
 * Notify every user who holds the role named on the current approval step.
 * Branch-scoped roles only hear about deals in their own branch.
 * The role name comes from approval configuration, not from a hardcoded branch.
 */
async function notifyApprovers(io, roleName, branchId, payload, exceptUserId) {
    if (!io || !roleName) return;

    const role = await Role.findOne({ name: roleName }).select('_id dataScope');
    if (!role) return;

    const query = { roleId: role._id };

    if (role.dataScope === 'branch') {
        query.branchId = branchId;
    }

    if (role.dataScope === 'own') {
        return;
    }

    const users = await User.find(query).select('_id');

    for (const user of users) {
        if (exceptUserId && String(user._id) === String(exceptUserId)) {
            continue;
        }
        emitToUser(io, user._id, payload);
    }
}

module.exports = {
    emitToUser,
    notifyApprovers
};
