require('dotenv').config();

const required = ['DATABASE_URL', 'SESSION_SECRET'];

const missing = required.filter(key => !process.env[key]);
if (missing.length > 0) {
    console.error('Missing required environment variables:', missing.join(', '));
    process.exit(1);
}

if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length < 32) {
    console.warn('Warning: SESSION_SECRET should be at least 32 characters');
}

module.exports = {
    database: {
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000
    },
    session: {
        secret: process.env.SESSION_SECRET,
        maxAge: 24 * 60 * 60 * 1000
    },
    google: {
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackUrl: process.env.GOOGLE_CALLBACK_URL || 'http://localhost:3001/auth/google/callback',
        enabled: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
    },
    server: {
        port: parseInt(process.env.PORT) || 3001
    }
};
