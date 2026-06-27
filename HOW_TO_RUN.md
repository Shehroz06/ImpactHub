# How to Run — ImpactHub

## Prerequisites

| Tool | Version |
|---|---|
| Node.js | 18+ |
| MySQL | 8.0+ |
| npm | 9+ |
| Docker + Docker Compose | (optional, for containerized setup) |

---

## Option A — Local Setup (Recommended for Development)

### 1. Clone and install dependencies

```bash
git clone <repo-url>
cd NGO-System
npm install
```

### 2. Create the database

Open MySQL and run the schema file:

```bash
mysql -u root -p < schema.sql
```

This creates the `ngo_system` database and all tables including:
`Users`, `NGO`, `Staff`, `Cause`, `Donation`, `Donation_Cause`,
`Volunteer`, `Volunteer_Event`, `Event`, `Feedback`, `Audit_Log`, `Staff_Activity`

### 3. Configure environment variables

```bash
cp .env.example .env
```

Then open `.env` and fill in your values:

```env
DB_HOST=localhost
DB_USER=root
DB_PASS=your_mysql_password
DB_NAME=ngo_system
JWT_SECRET=<generate with: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))">
PORT=3000
NODE_ENV=development

# Production only — leave blank in development
# ALLOWED_ORIGINS=https://yourdomain.com
```

> **Generate a strong JWT_SECRET:**
> ```bash
> node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
> ```

### 4. Seed an admin user

The system has no default admin. Create one directly in MySQL:

```sql
USE ngo_system;

INSERT INTO Users (name, email, password, role) VALUES (
  'Admin',
  'admin@example.com',
  '$2b$10$SKw..3VU9UcIosftwH6vfuYx3MCRsZ2egSOT6gkPWX3MUINy8Nmc6',
  'admin'
);
```

To generate a bcrypt hash for your password:

```bash
node -e "require('bcrypt').hash('your_password', 10).then(h => console.log(h))"
```

### 5. Start the server

```bash
npm start         # production mode
# or
npm run dev       # development mode (restarts on file change — Node 18+)
```

The server starts at **http://localhost:3000**

---

## Option B — Docker Compose

```bash
docker compose up --build
```

This starts both the Node.js app and a MySQL 8 container.

The app will be available at **http://localhost:3000**

> Make sure you have a `.env` file in the project root before running Docker Compose.
> The compose file reads from `.env` automatically.

---

## Running Tests

Tests use **Jest + Supertest** and mock the database — no real DB connection required.

```bash
npm test
```

Expected output:
```
Tests: 20 passed, 20 total
```

---

## Project Structure

```
NGO-System/
├── server.js          # Entry point — loads env, starts HTTP listener
├── app.js             # Express app factory (importable for tests)
├── db.js              # MySQL connection pool
├── routes/
│   ├── middleware.js  # requireAuth, requireRole, getStaffContext
│   ├── auth.js        # POST /api/auth/signup  /login  (rate-limited)
│   ├── public.js      # GET  /api/ngos  /api/causes  /api/public-stats
│   ├── donations.js   # /process-donation  /api/donations  /receipts/:id
│   ├── user.js        # /api/user/*  /api/feedbacks  /api/volunteer
│   ├── staff.js       # /api/staff/*
│   ├── admin.js       # /api/admin/*
│   └── reports.js     # /api/stats  /api/audit  /api/category_breakdown
├── public/            # Static frontend (served as-is)
│   ├── home.html
│   ├── login.html
│   ├── dashboard.html
│   ├── donate.html
│   ├── admin/         # Admin pages
│   └── staff/         # Staff pages
├── tests/             # Jest unit/integration tests (DB mocked)
├── schema.sql         # Full MySQL schema — run once to set up DB
├── .env.example       # Environment variable template
└── Dockerfile
```

---

## User Roles & Pages

| Role | Login | Key Pages |
|---|---|---|
| **Guest** | Not required | `home.html`, `donate.html` |
| **User** | Yes | `dashboard.html` (donate, volunteer, feedback) |
| **Staff** | Yes | `/staff/` (events, causes, volunteers, reports) |
| **Admin** | Yes | `/admin/` (approve/reject, donations, audit) |

### Creating a staff account

Staff accounts are created via the sign-up page with role `staff`. After signing up, they must join an NGO:
1. Log in → Staff Dashboard
2. Use "Join NGO" or "Create NGO" to get assigned
3. Can then create events/causes for approval

---

## Key API Endpoints

### Auth
```
POST /api/auth/signup    { name, email, password, role? }  → 201
POST /api/auth/login     { email, password }               → { token, role, name }
```

### Public
```
GET  /api/ngos                    → [{ id, name }]
GET  /api/causes                  → approved causes with amount collected
GET  /api/public-stats            → totalDonations, activecauses, registeredUsers
GET  /api/ngos/:ngoId/causes      → approved causes for one NGO
```

### Donations
```
POST /process-donation            { cause_id, amount, name, email, payment_method }
POST /api/donations               (auth required) { cause_id, amount }
GET  /api/donations/history       (auth required) → user's donation history
GET  /receipts/:id                → HTML receipt for a donation
```

### Staff (requires `staff` role + JWT)
```
GET  /api/staff/me
POST /api/staff/join-ngo          { ngo_id }
POST /api/staff/ngos              { name, description }
GET  /api/staff/events
POST /api/staff/events            { title, start_datetime, end_datetime, ... }
GET  /api/staff/causes
POST /api/staff/causes            { title, goal_amount, category, start_date, ... }
GET  /api/staff/volunteers
GET  /api/staff/event-assignments
POST /api/staff/event-assignments { event_id, volunteer_id, task, shift }
DEL  /api/staff/event-assignments/:assignmentId
GET  /api/staff/activity-log
POST /api/staff/activity-log      { action }
```

### Admin (requires `admin` role + JWT)
```
GET   /api/admin/causes           ?status=pending|approved|rejected
PATCH /api/admin/causes/:id/status  { status }
GET   /api/admin/events
PATCH /api/admin/events/:id/status  { status }
GET   /api/admin/donations        ?search=
GET   /api/admin/desk             ?kind=volunteers&q=&ngo_id=
GET   /api/stats
GET   /api/audit
GET   /api/category_breakdown
GET   /api/donation-trends
```

---

## Environment Variables Reference

| Variable | Required | Description |
|---|---|---|
| `DB_HOST` | Yes | MySQL hostname (`localhost` or container name) |
| `DB_USER` | Yes | MySQL username |
| `DB_PASS` | Yes | MySQL password |
| `DB_NAME` | Yes | Database name (e.g. `ngo_system`) |
| `JWT_SECRET` | Yes | Secret for signing JWTs — min 32 chars, random |
| `PORT` | No | HTTP port (default: `3000`) |
| `NODE_ENV` | No | `development` or `production` |
| `ALLOWED_ORIGINS` | No | Comma-separated CORS origins (e.g. `https://yourdomain.com`) — leave blank to allow all |

---

## Security Notes

- Auth endpoints (`/api/auth/signup`, `/api/auth/login`) are rate-limited to **20 requests per 15 minutes** per IP.
- Set `ALLOWED_ORIGINS` in production to restrict CORS to your frontend domain.
- Never commit `.env` to version control — it is in `.gitignore`.
- JWT tokens expire after **2 hours**.
- Passwords are hashed with **bcrypt (10 rounds)**.
- Admin role cannot be self-assigned via sign-up.
