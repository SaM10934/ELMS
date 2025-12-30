const express = require('express');
const router = express.Router();
const userService = require('../services/userService');
const { requireManager } = require('../middleware/auth');

router.get('/my-team', requireManager, async (req, res) => {
    try {
        const team = await userService.getTeamMembers(req.user.id);
        res.json(team);
    } catch (err) {
        res.status(500).json({ error: 'Failed to load team' });
    }
});

module.exports = router;
