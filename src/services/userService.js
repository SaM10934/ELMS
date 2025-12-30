const pool = require('../db');
const bcrypt = require('bcrypt');
const leaveService = require('./leaveService');
const auditService = require('./auditService');

async function findByEmail(email) {
    const result = await pool.query(
        'SELECT id, name, email, password, role, manager_id FROM users WHERE email = $1',
        [email]
    );
    return result.rows[0] || null;
}

async function findById(id) {
    const result = await pool.query(
        'SELECT id, name, email, role, manager_id FROM users WHERE id = $1',
        [id]
    );
    return result.rows[0] || null;
}

async function createUser({ name, email, password, role = 'employee', managerId = null }, actorIp) {
    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await pool.query(
        `INSERT INTO users (name, email, password, role, manager_id) 
         VALUES ($1, $2, $3, $4, $5) RETURNING id, name, email, role`,
        [name, email, hashedPassword, role, managerId]
    );

    const user = result.rows[0];
    await leaveService.initializeBalances(user.id);

    await auditService.log({
        actorId: user.id,
        entityType: 'user',
        entityId: user.id,
        action: 'signup',
        newValue: { name, email, role },
        ipAddress: actorIp
    });

    return user;
}

async function createOAuthUser(name, email, actorIp) {
    const defaultManager = await pool.query(
        "SELECT id FROM users WHERE role = 'manager' LIMIT 1"
    );
    const managerId = defaultManager.rows[0]?.id || null;

    const result = await pool.query(
        `INSERT INTO users (name, email, password, role, manager_id) 
         VALUES ($1, $2, 'google-oauth', 'employee', $3) RETURNING id, name, email, role`,
        [name, email, managerId]
    );

    const user = result.rows[0];
    await leaveService.initializeBalances(user.id);

    await auditService.log({
        actorId: user.id,
        entityType: 'user',
        entityId: user.id,
        action: 'oauth_signup',
        newValue: { name, email, role: 'employee' },
        ipAddress: actorIp
    });

    return user;
}

async function verifyPassword(user, password) {
    if (user.password === 'google-oauth') {
        return { valid: false, reason: 'google_only' };
    }
    const valid = await bcrypt.compare(password, user.password);
    return { valid };
}

async function getManagers() {
    const result = await pool.query(
        "SELECT id, name FROM users WHERE role IN ('manager', 'admin') ORDER BY name"
    );
    return result.rows;
}

async function getTeamMembers(managerId) {
    const result = await pool.query(
        'SELECT id, name, email FROM users WHERE manager_id = $1 ORDER BY name',
        [managerId]
    );
    return result.rows;
}

module.exports = {
    findByEmail,
    findById,
    createUser,
    createOAuthUser,
    verifyPassword,
    getManagers,
    getTeamMembers
};
