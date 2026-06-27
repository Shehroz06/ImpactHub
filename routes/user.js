const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../db');
const { requireAuth, requireRole } = require('./middleware');

const router = express.Router();

router.get('/user/me', requireAuth, async (req, res) => {
  try {
    const userId = req.user.user_id;
    const [rows] = await pool.query(
      `SELECT
         u.user_id,
         u.name,
         u.email,
         COALESCE(SUM(d.amount), 0) AS totalDonated,
         COALESCE(COUNT(DISTINCT dc.cause_id), 0) AS causesSupported
       FROM Users u
       LEFT JOIN Donation d ON d.user_id = u.user_id
       LEFT JOIN Donation_Cause dc ON dc.donation_id = d.donation_id
       WHERE u.user_id = ?
       GROUP BY u.user_id, u.name, u.email`,
      [userId]
    );
    if (!rows.length) return res.status(404).json({ message: 'User not found' });
    return res.json(rows[0]);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/user/update_profile', requireAuth, async (req, res) => {
  const { name, password } = req.body;
  try {
    const userId = req.user.user_id;
    if (password && password.trim()) {
      const hashed = await bcrypt.hash(password, 10);
      await pool.query('UPDATE Users SET name = ?, password = ? WHERE user_id = ?', [name, hashed, userId]);
    } else {
      await pool.query('UPDATE Users SET name = ? WHERE user_id = ?', [name, userId]);
    }
    return res.json({ message: 'Profile updated' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// Both /api/volunteer and /api/user/register_volunteer do the same thing (upsert volunteer record)
async function upsertVolunteer(req, res) {
  const { skills, ngo_id, availability } = req.body;
  try {
    const userId = req.user.user_id;
    const [existing] = await pool.query('SELECT volunteer_id FROM Volunteer WHERE user_id = ?', [userId]);

    if (existing.length) {
      await pool.query(
        'UPDATE Volunteer SET skill = ?, availability = ?, primary_ngo_id = ? WHERE user_id = ?',
        [skills || null, availability || null, ngo_id || null, userId]
      );
    } else {
      await pool.query(
        'INSERT INTO Volunteer (user_id, skill, availability, primary_ngo_id) VALUES (?, ?, ?, ?)',
        [userId, skills || null, availability || null, ngo_id || null]
      );
    }

    return res.json({ message: 'Volunteer registered/updated' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
}

router.post('/volunteer', requireAuth, upsertVolunteer);
router.post('/user/register_volunteer', requireAuth, upsertVolunteer);

router.post('/user/submit_feedback', requireAuth, requireRole('user'), async (req, res) => {
  const { ngo_id, rating, message } = req.body;
  try {
    const userId = req.user.user_id;
    const r = Number(rating);
    if (!Number.isFinite(r) || r < 1 || r > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }

    await pool.query(
      'INSERT INTO Feedback (user_id, ngo_id, rating, message) VALUES (?, ?, ?, ?)',
      [userId, ngo_id, r, message || null]
    );
    return res.json({ message: 'Feedback submitted' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// Feedback list — admin sees all, staff sees only their NGO
router.get('/feedbacks', requireAuth, requireRole('admin', 'staff'), async (req, res) => {
  try {
    const role = String(req.user.role || '').toLowerCase();
    const q = (req.query.q || '').toString().trim();
    const ngoIdParam = req.query.ngo_id ? Number(req.query.ngo_id) : null;

    let ngoId = ngoIdParam;

    if (role === 'staff') {
      const { getStaffContext } = require('./middleware');
      const ctx = await getStaffContext(req.user.user_id);
      if (!ctx) return res.status(404).json({ message: 'Staff record not found (assign NGO first).' });
      ngoId = ctx.ngo_id;
    }

    const params = [];
    const where = [];

    if (ngoId) { where.push('f.ngo_id = ?'); params.push(ngoId); }
    if (q) {
      where.push('(u.name LIKE ? OR u.email LIKE ? OR f.message LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like);
    }

    const sql = `
      SELECT
        f.feedback_id AS id,
        f.ngo_id,
        n.name AS ngo_name,
        f.rating,
        f.message,
        f.timestamp,
        u.user_id,
        u.name AS user_name,
        u.email AS user_email,
        u.role AS user_role
      FROM Feedback f
      JOIN Users u ON u.user_id = f.user_id
      JOIN NGO n ON n.ngo_id = f.ngo_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY f.timestamp DESC
      LIMIT 1000
    `;

    const [rows] = await pool.query(sql, params);
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;
