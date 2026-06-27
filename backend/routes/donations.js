const express = require('express');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const pool = require('../db');
const { requireAuth } = require('./middleware');

const router = express.Router();

const donationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests, please try again later.' },
});

// Guest donation — find or create user by email, then record donation
router.post('/process-donation', donationLimiter, async (req, res) => {
  try {
    const { cause_id, cause_name, amount, name, email, payment_method } = req.body;

    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({ message: 'Invalid amount' });
    }
    if (!email || !String(email).includes('@')) {
      return res.status(400).json({ message: 'Valid email required' });
    }

    let resolvedCauseId = cause_id ? Number(cause_id) : null;

    if (!resolvedCauseId && cause_name) {
      const [causeRows] = await pool.query(
        "SELECT cause_id FROM Cause WHERE title = ? AND status='approved' LIMIT 1",
        [cause_name]
      );
      if (!causeRows.length) return res.status(404).json({ message: 'Cause not found' });
      resolvedCauseId = causeRows[0].cause_id;
    }

    if (!resolvedCauseId) return res.status(400).json({ message: 'cause_id required' });

    const [[cause]] = await pool.query(
      'SELECT status FROM Cause WHERE cause_id = ? LIMIT 1',
      [resolvedCauseId]
    );
    if (!cause || String(cause.status).toLowerCase() !== 'approved') {
      return res.status(400).json({ message: 'Cause is not approved for donation' });
    }

    let userId;
    const [uRows] = await pool.query('SELECT user_id FROM Users WHERE email=? LIMIT 1', [email]);

    if (uRows.length) {
      userId = uRows[0].user_id;
    } else {
      const randomPass = crypto.randomBytes(16).toString('hex');
      const hashed = await bcrypt.hash(randomPass, 10);
      const displayName = name && name.trim() ? name.trim() : 'Anonymous';
      const [ins] = await pool.query(
        'INSERT INTO Users (name, email, password, role) VALUES (?, ?, ?, ?)',
        [displayName, email, hashed, 'user']
      );
      userId = ins.insertId;
    }

    if (!userId) {
      return res.status(500).json({ message: 'Internal error: userId not resolved' });
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const [donRes] = await conn.query(
        'INSERT INTO Donation (user_id, amount, payment_method) VALUES (?, ?, ?)',
        [userId, Number(amount), payment_method || 'physical']
      );

      await conn.query(
        'INSERT INTO Donation_Cause (donation_id, cause_id, amount_allocated) VALUES (?, ?, ?)',
        [donRes.insertId, resolvedCauseId, Number(amount)]
      );

      await conn.commit();
      return res.status(201).json({ message: 'Donation recorded', donationId: donRes.insertId });
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// Logged-in donation
router.post('/api/donations', requireAuth, donationLimiter, async (req, res) => {
  try {
    const { cause_id, amount, payment_method } = req.body;
    if (!cause_id || !amount || Number(amount) <= 0) {
      return res.status(400).json({ message: 'cause_id and valid amount required' });
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const [[cause]] = await conn.query(
        'SELECT status FROM Cause WHERE cause_id = ? LIMIT 1',
        [Number(cause_id)]
      );
      if (!cause || String(cause.status).toLowerCase() !== 'approved') {
        await conn.rollback();
        return res.status(400).json({ message: 'Cause is not approved for donation' });
      }

      const [donRes] = await conn.query(
        'INSERT INTO Donation (user_id, amount, payment_method) VALUES (?, ?, ?)',
        [req.user.user_id, Number(amount), payment_method || 'physical']
      );

      await conn.query(
        'INSERT INTO Donation_Cause (donation_id, cause_id, amount_allocated) VALUES (?, ?, ?)',
        [donRes.insertId, Number(cause_id), Number(amount)]
      );

      await conn.commit();
      return res.status(201).json({ message: 'Donation recorded', donationId: donRes.insertId });
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/api/donations/history', requireAuth, async (req, res) => {
  try {
    const userId = req.user.user_id;
    const [rows] = await pool.query(
      `SELECT
         d.donation_id AS id,
         d.donation_date AS date,
         c.title AS causeTitle,
         dc.amount_allocated AS amount,
         d.payment_method
       FROM Donation d
       JOIN Donation_Cause dc ON dc.donation_id = d.donation_id
       JOIN Cause c ON c.cause_id = dc.cause_id
       WHERE d.user_id = ?
       ORDER BY d.donation_date DESC
       LIMIT 200`,
      [userId]
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// Donation receipt — owner or admin only
router.get('/receipts/:id', requireAuth, async (req, res) => {
  const donationId = Number(req.params.id);
  if (!donationId) return res.status(400).send('<h2>Invalid receipt ID</h2>');

  try {
    const [[row]] = await pool.query(
      `SELECT
         d.donation_id,
         d.user_id,
         d.donation_date,
         d.amount,
         d.payment_method,
         u.name  AS donor_name,
         u.email AS donor_email,
         c.title AS cause_title,
         n.name  AS ngo_name
       FROM Donation d
       JOIN Users u ON u.user_id = d.user_id
       JOIN Donation_Cause dc ON dc.donation_id = d.donation_id
       JOIN Cause c ON c.cause_id = dc.cause_id
       JOIN NGO n ON n.ngo_id = c.ngo_id
       WHERE d.donation_id = ?
       LIMIT 1`,
      [donationId]
    );

    if (!row) return res.status(404).send('<h2>Receipt not found</h2>');

    const isOwner = Number(row.user_id) === Number(req.user.user_id);
    const isAdmin = String(req.user.role).toLowerCase() === 'admin';
    if (!isOwner && !isAdmin) return res.status(403).send('<h2>Access denied</h2>');

    const date = new Date(row.donation_date).toLocaleDateString('en-US', {
      year: 'numeric', month: 'long', day: 'numeric'
    });
    const amount = Number(row.amount).toFixed(2);

    res.setHeader('Content-Type', 'text/html');
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Donation Receipt #${row.donation_id}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', Arial, sans-serif; background: #f4f7f6; display: flex; justify-content: center; padding: 40px 16px; }
    .receipt { background: #fff; max-width: 520px; width: 100%; border-radius: 12px; box-shadow: 0 4px 24px rgba(0,0,0,.1); overflow: hidden; }
    .header { background: #2e7d32; color: #fff; padding: 32px 32px 24px; text-align: center; }
    .header h1 { font-size: 1.5rem; margin-bottom: 4px; }
    .header p { opacity: .85; font-size: .9rem; }
    .checkmark { font-size: 3rem; margin-bottom: 12px; }
    .body { padding: 32px; }
    .row { display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #f0f0f0; }
    .row:last-child { border-bottom: none; }
    .label { color: #666; font-size: .9rem; }
    .value { font-weight: 600; color: #1a1a1a; text-align: right; max-width: 60%; }
    .amount-row .value { color: #2e7d32; font-size: 1.25rem; }
    .footer { background: #f9f9f9; padding: 20px 32px; text-align: center; font-size: .8rem; color: #888; border-top: 1px solid #eee; }
    @media print { body { background: #fff; padding: 0; } .receipt { box-shadow: none; border-radius: 0; } }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="header">
      <div class="checkmark">✅</div>
      <h1>Donation Receipt</h1>
      <p>Thank you for your generous contribution!</p>
    </div>
    <div class="body">
      <div class="row">
        <span class="label">Receipt No.</span>
        <span class="value">#${row.donation_id}</span>
      </div>
      <div class="row">
        <span class="label">Date</span>
        <span class="value">${date}</span>
      </div>
      <div class="row">
        <span class="label">Donor</span>
        <span class="value">${escapeHtml(row.donor_name)}</span>
      </div>
      <div class="row">
        <span class="label">Email</span>
        <span class="value">${escapeHtml(row.donor_email)}</span>
      </div>
      <div class="row">
        <span class="label">Cause</span>
        <span class="value">${escapeHtml(row.cause_title)}</span>
      </div>
      <div class="row">
        <span class="label">NGO</span>
        <span class="value">${escapeHtml(row.ngo_name)}</span>
      </div>
      <div class="row">
        <span class="label">Payment Method</span>
        <span class="value">${row.payment_method}</span>
      </div>
      <div class="row amount-row">
        <span class="label">Amount Donated</span>
        <span class="value">PKR ${amount}</span>
      </div>
    </div>
    <div class="footer">
      <p>This receipt is auto-generated. For queries, contact the NGO directly.</p>
      <p style="margin-top:8px"><a href="/" style="color:#2e7d32">← Back to NGO System</a> &nbsp;|&nbsp; <a href="#" onclick="window.print()" style="color:#2e7d32">Print Receipt</a></p>
    </div>
  </div>
</body>
</html>`);
  } catch (e) {
    return res.status(500).send('<h2>Error loading receipt</h2>');
  }
});

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

module.exports = router;
