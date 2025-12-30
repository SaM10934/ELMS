# ELMS - Employee Leave Management System

A production-hardened leave management system for ~50 employees.

## Tech Stack

- **Runtime**: Node.js + Express
- **Database**: PostgreSQL (Neon serverless)
- **Sessions**: PostgreSQL-backed (connect-pg-simple)
- **Auth**: Session-based + Google OAuth
- **Validation**: Zod

## Quick Start

```bash
npm install
npm start
```

**App:** http://localhost:3001  
**Health:** http://localhost:3001/health

## Project Structure

```
src/
├── app.js              # Main entry
├── config.js           # Environment validation
├── db.js               # Database pool
├── middleware/         # Auth, validation
├── services/           # Business logic
└── routes/             # HTTP handlers
```

## Environment Variables

Create a `.env` file:

```
DATABASE_URL=postgresql://...
SESSION_SECRET=your-32-char-secret
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
```

## Test Accounts

| Role | Email | Password |
|------|-------|----------|
| HR | hr@company.com | password123 |
| Manager | manager@company.com | password123 |
| Employee | employee@company.com | password123 |

## Features

- ✅ Multi-approval workflow (managers need HR + peer approval)
- ✅ FOR UPDATE locks prevent race conditions
- ✅ Audit logging for compliance
- ✅ Rate limiting on auth endpoints
- ✅ Server-side input validation
