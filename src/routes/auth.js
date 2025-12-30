const express = require('express');
const passport = require('passport');
const router = express.Router();
const userService = require('../services/userService');
const auditService = require('../services/auditService');
const { validate, schemas } = require('../middleware/validate');

router.get('/managers', async (req, res) => {
    try {
        const managers = await userService.getManagers();
        res.json(managers);
    } catch (err) {
        res.status(500).json({ error: 'Failed to load managers' });
    }
});

router.post('/signup', validate(schemas.signup), async (req, res) => {
    try {
        const { name, email, password, manager_id } = req.body;

        const existing = await userService.findByEmail(email);
        if (existing) {
            return res.status(400).json({ error: 'Email already registered' });
        }

        const user = await userService.createUser({
            name,
            email,
            password,
            managerId: manager_id
        }, req.ip);

        req.session.user = user;
        res.status(201).json({ user, message: 'Account created' });
    } catch (err) {
        res.status(500).json({ error: 'Signup failed' });
    }
});

router.post('/login', validate(schemas.login), async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await userService.findByEmail(email);
        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const { valid, reason } = await userService.verifyPassword(user, password);

        if (reason === 'google_only') {
            return res.status(401).json({ error: 'Please use Google Sign-In' });
        }

        if (!valid) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const sessionUser = { id: user.id, name: user.name, email: user.email, role: user.role };
        req.session.user = sessionUser;

        await auditService.log({
            actorId: user.id,
            entityType: 'user',
            entityId: user.id,
            action: 'login',
            ipAddress: req.ip
        });

        res.json({ user: sessionUser, message: 'Login successful' });
    } catch (err) {
        res.status(500).json({ error: 'Login failed' });
    }
});

router.post('/logout', (req, res) => {
    const userId = req.session?.user?.id;
    req.session.destroy((err) => {
        if (userId) {
            auditService.log({
                actorId: userId,
                entityType: 'user',
                entityId: userId,
                action: 'logout',
                ipAddress: req.ip
            });
        }
        res.json({ message: 'Logged out' });
    });
});

router.get('/me', (req, res) => {
    const user = req.session?.user || req.user;
    if (user) {
        res.json({ user });
    } else {
        res.status(401).json({ error: 'Not logged in' });
    }
});

router.get('/google', passport.authenticate('google', { scope: ['profile', 'email'] }));

router.get('/google/callback',
    passport.authenticate('google', { failureRedirect: '/?error=auth_failed' }),
    (req, res) => {
        req.session.user = req.user;
        res.redirect('/');
    }
);

module.exports = router;
