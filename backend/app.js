const express = require('express');
const cors = require('cors');
const path = require('path');

const authRoutes     = require('./routes/auth');
const publicRoutes   = require('./routes/public');
const donationRoutes = require('./routes/donations');
const userRoutes     = require('./routes/user');
const staffRoutes    = require('./routes/staff');
const adminRoutes    = require('./routes/admin');
const reportRoutes   = require('./routes/reports');

const app = express();

const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(o => o.trim())
  : null;

app.use(cors({
  origin: allowedOrigins
    ? (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
        return cb(new Error('Not allowed by CORS'));
      }
    : true,
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const PUBLIC_DIR = path.join(__dirname, '../frontend');
app.use(express.static(PUBLIC_DIR));

app.use('/api/auth',  authRoutes);
app.use('/api',       publicRoutes);
app.use('/',          donationRoutes);
app.use('/api',       userRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api',       reportRoutes);

app.get('/', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'home.html')));
app.get('/health', (req, res) => res.json({ ok: true }));
app.use((req, res) => res.status(404).json({ message: 'Not found' }));

module.exports = app;
