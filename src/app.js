const config = require('./config');
const express = require('express');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const rateLimit = require('express-rate-limit');
const path = require('path');

const pool = require('./db');
const userService = require('./services/userService');
const { auditMiddleware } = require('./services/auditService');

const authRoutes = require('./routes/auth');
const leaveRoutes = require('./routes/leaves');
const adminRoutes = require('./routes/admin');

const app = express();

app.set('trust proxy', 1);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use(session({
    store: new pgSession({
        pool,
        tableName: 'session',
        createTableIfMissing: true
    }),
    secret: config.session.secret,
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: false,
        httpOnly: true,
        maxAge: config.session.maxAge
    }
}));

app.use(passport.initialize());
app.use(passport.session());

passport.serializeUser((user, done) => {
    done(null, { id: user.id, name: user.name, email: user.email, role: user.role });
});

passport.deserializeUser((user, done) => {
    done(null, user);
});

if (config.google.enabled) {
    passport.use(new GoogleStrategy({
        clientID: config.google.clientId,
        clientSecret: config.google.clientSecret,
        callbackURL: config.google.callbackUrl
    }, async (accessToken, refreshToken, profile, done) => {
        try {
            const email = profile.emails[0].value;
            const name = profile.displayName;

            let user = await userService.findByEmail(email);

            if (!user) {
                user = await userService.createOAuthUser(name, email, null);
            }

            return done(null, {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role
            });
        } catch (err) {
            return done(err, null);
        }
    }));
}

const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    message: { error: 'Too many requests, please try again later' }
});

app.use(auditMiddleware);
app.use('/api', limiter);
app.use('/api', authRoutes);
app.use('/api', leaveRoutes);
app.use('/api', adminRoutes);

if (config.google.enabled) {
    app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'] }));
    app.get('/auth/google/callback',
        passport.authenticate('google', { failureRedirect: '/?error=auth_failed' }),
        (req, res) => {
            req.session.user = req.user;
            res.redirect('/');
        }
    );
}

app.get('/health', async (req, res) => {
    try {
        await pool.query('SELECT 1');
        res.json({ status: 'ok' });
    } catch (err) {
        res.status(503).json({ status: 'error' });
    }
});

app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.use((err, req, res, next) => {
    console.error('Error:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
});

process.on('SIGTERM', async () => {
    console.log('Shutting down...');
    await pool.end();
    process.exit(0);
});

app.listen(config.server.port, () => {
    console.log(`Server running at http://localhost:${config.server.port}`);
});

module.exports = app;
