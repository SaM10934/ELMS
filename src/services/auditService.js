const pool = require('../db');

async function log({ actorId, entityType, entityId, action, oldValue = null, newValue = null, ipAddress = null }) {
    try {
        await pool.query(
            `INSERT INTO audit_log (actor_id, entity_type, entity_id, action, old_value, new_value, ip_address)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [actorId, entityType, entityId, action,
                oldValue ? JSON.stringify(oldValue) : null,
                newValue ? JSON.stringify(newValue) : null,
                ipAddress]
        );
    } catch (err) {
        console.error('Audit log failed:', err.message);
    }
}

function auditMiddleware(req, res, next) {
    req.audit = (options) => log({
        ...options,
        actorId: req.user?.id,
        ipAddress: req.ip
    });
    next();
}

module.exports = { log, auditMiddleware };
