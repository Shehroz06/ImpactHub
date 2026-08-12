const express  = require('express');
const bcrypt   = require('bcrypt');
const jwt      = require('jsonwebtoken');
const crypto   = require('crypto');
const rateLimit = require('express-rate-limit');
const pool     = require('../db');
const { sendVerificationEmail } = require('./email');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many attempts, please try again later.' },
});

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

const tokenExpiry = () => new Date(Date.now() + 24 * 3_600_000);

function makeVerificationToken() {
  return { token: generateToken(), expiry: tokenExpiry() };
}

router.post('/signup', authLimiter, async (req, res) => {
  const { name, email, password, role } = req.body;

  if (!name || !String(name).trim())
    return res.status(400).json({ message: 'Name is required.' });
  if (!email || !String(email).includes('@'))
    return res.status(400).json({ message: 'Valid email is required.' });
  if (!password || String(password).length < 8)
    return res.status(400).json({ message: 'Password must be at least 8 characters.' });

  const allowedRoles = ['user', 'staff'];
  const safeRole = allowedRoles.includes((role || '').toLowerCase()) ? role.toLowerCase() : 'user';

  try {
    const [exists] = await pool.query('SELECT user_id FROM Users WHERE email = ?', [email]);
    if (exists.length) return res.status(409).json({ message: 'Email already registered.' });

    const hashed = await bcrypt.hash(password, 10);
    const { token, expiry } = makeVerificationToken();

    const [ins] = await pool.query(
      'INSERT INTO Users (name, email, password, role, verification_token, token_expiry) VALUES (?, ?, ?, ?, ?, ?)',
      [name.trim(), email.trim().toLowerCase(), hashed, safeRole, token, expiry]
    );

    await sendVerificationEmail(email, name, token).catch(err => {
      console.error('[EMAIL] Failed to send verification email:', err.message);
    });

    return res.status(201).json({
      message: 'Account created. Please check your email to verify your account.',
      user_id: ins.insertId,
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/login', authLimiter, async (req, res) => {
  const { email, password } = req.body;
  try {
    const [rows] = await pool.query(
      'SELECT user_id, name, password, role, email_verified FROM Users WHERE email = ?',
      [email]
    );
    if (!rows.length) return res.status(401).json({ message: 'Invalid credentials' });

    const user = rows[0];
    const ok   = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ message: 'Invalid credentials' });

    // Admins bypass email verification (they are created manually in the DB)
    if (!user.email_verified && user.role !== 'admin' && process.env.SKIP_EMAIL_VERIFICATION !== 'true') {
      return res.status(403).json({
        message: 'Please verify your email before logging in.',
        unverified: true,
        email,
      });
    }

    const token = jwt.sign(
      { user_id: user.user_id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.json({ message: 'Login successful', token, role: user.role, name: user.name, email });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/verify-email', async (req, res) => {
  const { token } = req.query;
  if (!token) return res.status(400).json({ message: 'Verification token is required.' });

  try {
    const [rows] = await pool.query(
      'SELECT user_id, token_expiry FROM Users WHERE verification_token = ?',
      [token]
    );
    if (!rows.length) return res.status(400).json({ message: 'Invalid or already-used verification link.' });

    const user = rows[0];
    if (new Date() > new Date(user.token_expiry)) {
      return res.status(400).json({ message: 'This verification link has expired. Please request a new one.' });
    }

    await pool.query(
      'UPDATE Users SET email_verified = 1, verification_token = NULL, token_expiry = NULL WHERE user_id = ?',
      [user.user_id]
    );

    return res.json({ message: 'Email verified successfully. You can now log in.' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/resend-verification', authLimiter, async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ message: 'Email is required.' });

  try {
    const [rows] = await pool.query(
      'SELECT user_id, name, email_verified FROM Users WHERE email = ?',
      [email.trim().toLowerCase()]
    );

    // Return success even if not found — don't leak whether email exists
    if (!rows.length || rows[0].email_verified) {
      return res.json({ message: 'If this email is registered and unverified, a new link has been sent.' });
    }

    const user = rows[0];
    const { token, expiry } = makeVerificationToken();

    await pool.query(
      'UPDATE Users SET verification_token = ?, token_expiry = ? WHERE user_id = ?',
      [token, expiry, user.user_id]
    );

    await sendVerificationEmail(email, user.name, token).catch(err => {
      console.error('[EMAIL] Failed to resend:', err.message);
    });

    return res.json({ message: 'If this email is registered and unverified, a new link has been sent.' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;
