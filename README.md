# ImpactHub — NGO Management System

A full-stack web platform for NGO management, volunteer coordination, donation tracking, and impact reporting.

## Tech Stack

- **Backend**: Node.js 18 + Express 5 (CommonJS)
- **Database**: MySQL 8 (mysql2/promise pool)
- **Auth**: JWT + bcrypt, role-based access control
- **Frontend**: Vanilla HTML / CSS / JavaScript (Multi-Page Application)
- **Containerization**: Docker + Docker Compose

## User Roles

| Role | Access |
|---|---|
| **Guest** | Browse approved NGOs/causes, donate anonymously |
| **User** | Donate, volunteer, submit feedback, view history |
| **NGO Staff** | Create events/causes (pending approval), manage volunteers |
| **Admin** | Approve/reject causes & events, manage donations, audit logs |

## Quick Start

See [HOW_TO_RUN.md](HOW_TO_RUN.md) for full setup instructions.

```bash
# 1. Install dependencies
npm install

# 2. Set up database
mysql -u root -p < schema.sql

# 3. Configure environment
cp .env.example .env   # then fill in DB_HOST, DB_USER, DB_PASS, DB_NAME, JWT_SECRET

# 4. Start server
npm start              # or: npm run dev  (auto-restart on change)
```

Open **http://localhost:3000** in your browser.

## Docker

```bash
docker compose up --build
```

## Running Tests

```bash
npm test
# 20 tests: auth routes, public routes, donation flow (all pass with mocked DB)
```

## Project Structure

```
ImpactHub/
├── server.js          # Entry point — env validation + HTTP listener
├── app.js             # Express app factory (used by tests)
├── db.js              # MySQL connection pool
├── routes/
│   ├── middleware.js  # requireAuth, requireRole, getStaffContext
│   ├── auth.js        # POST /api/auth/signup  /login
│   ├── public.js      # GET  /api/ngos  /api/causes  /api/public-stats
│   ├── donations.js   # /process-donation  /api/donations  /receipts/:id
│   ├── user.js        # /api/user/*  /api/feedbacks  /api/volunteer
│   ├── staff.js       # /api/staff/*
│   ├── admin.js       # /api/admin/*
│   └── reports.js     # /api/stats  /api/audit  /api/donation-trends
├── public/            # Static frontend
│   ├── home.html      # Landing page
│   ├── login.html     # Auth (login + register)
│   ├── dashboard.html # User dashboard
│   ├── donate.html    # Donation page (guest + registered)
│   ├── register_ngo.html  # NGO registration for staff
│   ├── admin/         # Admin panel pages
│   └── staff/         # NGO Staff panel pages
├── tests/             # Jest + Supertest (DB mocked)
├── schema.sql         # MySQL schema — run once to set up DB
├── .env.example       # Environment variable template
└── Dockerfile
```
