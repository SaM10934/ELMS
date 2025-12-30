const pool = require('../db');

const getSessionUser = (req) => req.session?.user || req.user;

const requireAuth = (req, res, next) => {
    const user = getSessionUser(req);
    if (!user) {
        return res.status(401).json({ error: 'Please login first' });
    }
    req.user = user;
    next();
};

const requireManager = async (req, res, next) => {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
        return res.status(401).json({ error: 'Please login first' });
    }

    try {
        const result = await pool.query('SELECT role FROM users WHERE id = $1', [sessionUser.id]);
        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'User not found' });
        }

        const dbRole = result.rows[0].role;
        if (!['manager', 'admin'].includes(dbRole)) {
            return res.status(403).json({ error: 'Manager access required' });
        }

        req.user = { ...sessionUser, role: dbRole };
        next();
    } catch (err) {
        res.status(500).json({ error: 'Authorization check failed' });
    }
};

const requireHR = async (req, res, next) => {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
        return res.status(401).json({ error: 'Please login first' });
    }

    try {
        const result = await pool.query('SELECT role FROM users WHERE id = $1', [sessionUser.id]);
        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'User not found' });
        }

        const dbRole = result.rows[0].role;
        if (!['hr', 'admin'].includes(dbRole)) {
            return res.status(403).json({ error: 'HR access required' });
        }

        req.user = { ...sessionUser, role: dbRole };
        next();
    } catch (err) {
        res.status(500).json({ error: 'Authorization check failed' });
    }
};

const requireApprover = async (req, res, next) => {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
        return res.status(401).json({ error: 'Please login first' });
    }

    try {
        const result = await pool.query('SELECT role FROM users WHERE id = $1', [sessionUser.id]);
        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'User not found' });
        }

        const dbRole = result.rows[0].role;
        if (!['manager', 'hr', 'admin'].includes(dbRole)) {
            return res.status(403).json({ error: 'Approver access required' });
        }

        req.user = { ...sessionUser, role: dbRole };
        next();
    } catch (err) {
        res.status(500).json({ error: 'Authorization check failed' });
    }
};

module.exports = {
    getSessionUser,
    requireAuth,
    requireManager,
    requireHR,
    requireApprover
};
