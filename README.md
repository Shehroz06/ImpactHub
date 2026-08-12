# ImpactHub 

A full-stack web platform for NGO management, volunteer coordination, donation tracking, and impact reporting.

ImpactHub gives an NGO's staff a place to register their organization, publish causes and events, and coordinate volunteers, while giving donors and volunteers a public storefront to discover approved NGOs, give, and sign up to help. Everything is gated through an admin approval queue — NGOs, causes, and events only go live once an admin reviews and approves them — so the public-facing pages only ever show vetted content. It's built as a learning/portfolio project: a real Express + MySQL backend with JWT auth, role-based access control, and a vanilla-JS multi-page frontend, with no framework or build step in the way.

**This project is free for educational and non-profit use only — not for commercial/business use.** See [License](#license) below.

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Node.js 18 + Express 5 (CommonJS) |
| Database | MySQL 8 (mysql2/promise pool) |
| Auth | JWT + bcrypt, role-based access control |
| Frontend | Vanilla HTML / CSS / JavaScript (Multi-Page Application) |
| Email | Nodemailer (Gmail SMTP) — email verification |
| Containerization | Docker |

## User Roles

| Role | Access |
|---|---|
| **Guest** | Browse approved NGOs/causes, donate anonymously |
| **User** | Donate, volunteer, submit feedback, view donation history |
| **NGO Staff** | Create events/causes (pending admin approval), manage volunteers |
| **Admin** | Approve/reject NGOs, causes & events; manage donations; audit logs |

---

## Project Structure

```
ImpactHub/
├── backend/
│   ├── routes/
│   │   ├── middleware.js  # requireAuth, requireRole, getStaffContext
│   │   ├── auth.js        # /api/auth/signup  /login  /verify-email  /resend-verification
│   │   ├── public.js      # /api/ngos  /api/causes  /api/public-stats
│   │   ├── donations.js   # /process-donation  /api/donations  /receipts/:id
│   │   ├── user.js        # /api/user/*  /api/feedbacks  /api/volunteer
│   │   ├── staff.js       # /api/staff/*
│   │   ├── admin.js       # /api/admin/*
│   │   ├── reports.js     # /api/stats  /api/audit  /api/donation-trends
│   │   └── email.js       # sendVerificationEmail (nodemailer)
│   ├── app.js             # Express app factory (imported by server.js and tests)
│   └── db.js              # MySQL connection pool
├── frontend/
│   ├── home.html          # Landing page
│   ├── login.html         # Auth — sign in + register
│   ├── dashboard.html     # User dashboard
│   ├── donate.html        # Donation page (guest + registered)
│   ├── register_ngo.html  # NGO registration for staff
│   ├── verify-email.html  # Email verification page
│   ├── admin/             # Admin panel pages
│   ├── staff/             # NGO Staff panel pages
│   └── assets/
│       ├── css/shell.css  # Shared design system
│       └── js/
│           ├── auth.js    # window.auth — JWT helpers, hamburger nav
│           └── utils.js   # window.utils — safeText, api, badge
├── tests/                 # Jest + Supertest (DB mocked — no real DB needed)
├── database/
│   └── schema.sql         # Full MySQL schema — run once for fresh install
├── server.js              # Entry point — env validation + HTTP listener
├── .env.example           # Environment variable template
└── Dockerfile
```

---

## Setup — Local Development

### 1. Clone and install

```bash
git clone <repo-url>
cd ImpactHub
npm install
```

### 2. Create the database

```bash
mysql -u root -p < database/schema.sql
```

This creates the `ngo_system` database with all tables: `Users`, `NGO`, `Staff`, `Cause`, `Donation`, `Donation_Cause`, `Volunteer`, `Volunteer_Event`, `Event`, `Feedback`, `Audit_Log`, `Staff_Activity`.

### 3. Configure environment

```bash
cp .env.example .env
```

Fill in your values:

```env
DB_HOST=localhost
DB_USER=root
DB_PASS=your_mysql_password
DB_NAME=ngo_system
JWT_SECRET=<see below>
PORT=3000
NODE_ENV=development

# Email verification (Gmail SMTP)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_gmail@gmail.com
SMTP_PASS=your_gmail_app_password   # Generate at myaccount.google.com → App Passwords
APP_URL=http://localhost:3000

# Production only — leave blank in development
# ALLOWED_ORIGINS=https://yourdomain.com
```

Generate a strong JWT secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 4. Create an admin user

No default admin exists. Insert one directly in MySQL with a bcrypt-hashed password and `email_verified = 1`:

```sql
USE ngo_system;

INSERT INTO Users (name, email, password, role, email_verified) VALUES (
  'Admin',
  'admin@example.com',
  '$2b$10$SKw..your_hash_here',
  'admin',
  1
);
```

Generate a bcrypt hash for your chosen password:

```bash
node -e "require('bcrypt').hash('your_password', 10).then(h => console.log(h))"
```

### 5. Start the server

```bash
npm start         # production
npm run dev       # development (auto-restart on file change — Node 18+)
```

Open **http://localhost:3000**

---

## Setup — Docker

```bash
docker compose up --build
```

Starts both the Node.js app and a MySQL 8 container. App available at **http://localhost:3000**.

> Make sure `.env` exists in the project root — Docker Compose reads from it automatically.

---

## Running Tests

Tests mock the database — no real MySQL connection required.

```bash
npm test
```

Expected output: `Tests: 21 passed, 21 total`

---


## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DB_HOST` | Yes | MySQL hostname |
| `DB_USER` | Yes | MySQL username |
| `DB_PASS` | Yes | MySQL password |
| `DB_NAME` | Yes | Database name (`ngo_system`) |
| `JWT_SECRET` | Yes | Random string, min 32 chars |
| `PORT` | No | HTTP port (default `3000`) |
| `NODE_ENV` | No | `development` or `production` |
| `SMTP_HOST` | No | SMTP server (default `smtp.gmail.com`) |
| `SMTP_PORT` | No | SMTP port (default `587`) |
| `SMTP_USER` | No | Gmail address for sending verification emails |
| `SMTP_PASS` | No | Gmail App Password |
| `APP_URL` | No | Public base URL for verification links (default `http://localhost:3000`) |
| `ALLOWED_ORIGINS` | No | Comma-separated CORS origins (production only) |

---

## Security

- **Transport & headers** — `helmet` is mounted before all routes (CSP currently disabled — frontend still uses inline scripts).
- **Auth** — JWT in `Authorization: Bearer` header, signed with `JWT_SECRET`, expires after **7 days**. Passwords hashed with **bcrypt (10 rounds)**.
- **Rate limiting** — auth endpoints: **20 requests / 15 min / IP**. Donation and other write endpoints: **30 requests / 15 min / IP**.
- **Email verification** — required before login for `user`/`staff`/`volunteer` roles (admin exempt, since admins are provisioned directly in MySQL). Can be bypassed for local testing only via `SKIP_EMAIL_VERIFICATION=true` in `.env` — **must be `false` (or unset) in any real deployment.**
- **Role-based access control** — `requireAuth` + `requireRole()` middleware guard every non-public route. Admin role cannot be self-assigned via sign-up.
- **IDOR protection** — donation receipts and other user-owned resources check that the requester is the resource's owner or an admin before returning data.
- **CORS** — set `ALLOWED_ORIGINS` in production to restrict origins; defaults to permissive in development only.
- **Secrets** — never commit `.env` (it's in `.gitignore`). Use a Gmail **App Password** for `SMTP_PASS`, never the account's real password — a real password is rejected by Gmail outright (`535 Bad Credentials`) and, if it were accepted, would be far too high-privilege to hand to an app config.
- **Known gaps** — see `remaining_issues` in project notes: email format validation is a plain `@` check, no upper bound on donation amounts, `bcrypt` rounds could move to 12. None of these are exploitable for privilege escalation as of the last review.

---

## License

ImpactHub is licensed under the **[PolyForm Noncommercial License 1.0.0](LICENCE)**.

In short:

- ✅ Free to use, modify, and redistribute for **personal projects, education, research, and non-profit/charitable organizations**.
- ❌ **Not licensed for any commercial or business use** — including use by or for a for-profit company, or use in a product/service you sell or monetize.

If you want to use ImpactHub commercially, contact the author to discuss licensing terms. See the [LICENCE](LICENCE) file for the full legal text.
