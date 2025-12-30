const express = require('express');
const router = express.Router();
const leaveService = require('../services/leaveService');
const pool = require('../db');
const { requireAuth, requireApprover } = require('../middleware/auth');
const { validate, schemas } = require('../middleware/validate');

router.get('/leave-types', requireAuth, async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM leave_types ORDER BY id');
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: 'Failed to load leave types' });
    }
});

router.get('/balances', requireAuth, async (req, res) => {
    try {
        const balances = await leaveService.getBalances(req.user.id);
        res.json(balances);
    } catch (err) {
        res.status(500).json({ error: 'Failed to load balances' });
    }
});

router.get('/leaves', requireAuth, async (req, res) => {
    try {
        const requests = await leaveService.getLeaveRequests(req.user.id);
        res.json(requests);
    } catch (err) {
        res.status(500).json({ error: 'Failed to load requests' });
    }
});

router.post('/leaves', requireAuth, validate(schemas.leaveRequest), async (req, res) => {
    try {
        const result = await leaveService.submitLeaveRequest(
            req.user.id,
            req.body,
            req.ip
        );

        const message = result.requiresMultiApproval
            ? 'Request submitted - requires HR + Manager approval'
            : 'Request submitted - awaiting manager approval';

        res.status(201).json({ id: result.id, days: result.days, message });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

router.get('/pending', requireApprover, async (req, res) => {
    try {
        const pending = await leaveService.getPendingRequests(req.user.id, req.user.role);
        res.json(pending);
    } catch (err) {
        res.status(500).json({ error: 'Failed to load pending requests' });
    }
});

router.post('/leaves/:id/approve', requireApprover, validate(schemas.approval), async (req, res) => {
    try {
        const result = await leaveService.approveRequest(
            parseInt(req.params.id),
            req.user.id,
            req.user.role,
            req.body.comment,
            req.ip
        );
        res.json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

router.post('/leaves/:id/reject', requireApprover, validate(schemas.approval), async (req, res) => {
    try {
        const result = await leaveService.rejectRequest(
            parseInt(req.params.id),
            req.user.id,
            req.user.role,
            req.body.comment,
            req.ip
        );
        res.json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

router.get('/calendar', requireAuth, async (req, res) => {
    try {
        const events = await leaveService.getCalendar();
        res.json(events);
    } catch (err) {
        res.status(500).json({ error: 'Failed to load calendar' });
    }
});

module.exports = router;
