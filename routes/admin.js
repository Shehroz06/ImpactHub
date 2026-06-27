const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('./middleware');

const router = express.Router();

// ---- Causes ----
router.get('/causes', requireAuth, requireRole('admin'), async (req, res) => {
  const status = (req.query.status || '').toLowerCase();
  const allowed = ['pending', 'approved', 'rejected'];
  const where = allowed.includes(status) ? 'WHERE c.status = ?' : '';
  const params = allowed.includes(status) ? [status] : [];

  try {
    const [rows] = await pool.query(
      `SELECT
         c.cause_id AS id,
         c.title,
         c.goal_amount,
         c.status,
         n.name AS ngo_name,
         COALESCE(SUM(dc.amount_allocated), 0) AS raised_amount
       FROM Cause c
       JOIN NGO n ON n.ngo_id = c.ngo_id
       LEFT JOIN Donation_Cause dc ON dc.cause_id = c.cause_id
       ${where}
       GROUP BY c.cause_id, c.title, c.goal_amount, c.status, n.name
       ORDER BY c.cause_id DESC`,
      params
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/causes', requireAuth, requireRole('admin'), async (req, res) => {
  const { ngo_id, title, goal_amount, category, start_date, end_date, description } = req.body;
  try {
    const [r] = await pool.query(
      `INSERT INTO Cause (ngo_id, title, description, goal_amount, category, start_date, end_date, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'approved')`,
      [ngo_id, title, description, goal_amount, category || null, start_date || null, end_date || null]
    );
    await pool.query('INSERT INTO Audit_Log (admin_id, action) VALUES (?, ?)', [
      req.user.user_id, `Created cause #${r.insertId}: ${title}`,
    ]);
    return res.status(201).json({ message: 'Cause created', id: r.insertId });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.put('/causes/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  const { ngo_id, title, goal_amount, category, start_date, end_date, description, status } = req.body;
  try {
    await pool.query(
      `UPDATE Cause
       SET ngo_id=?, title=?, description=?, goal_amount=?, category=?, start_date=?, end_date=?, status=COALESCE(?, status)
       WHERE cause_id=?`,
      [ngo_id, title, description, goal_amount, category || null, start_date || null, end_date || null, status || null, id]
    );
    await pool.query('INSERT INTO Audit_Log (admin_id, action) VALUES (?, ?)', [
      req.user.user_id, `Updated cause #${id}: ${title}`,
    ]);
    return res.json({ message: 'Cause updated' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.patch('/causes/:id/status', requireAuth, requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;
  const allowed = ['pending', 'approved', 'rejected'];
  if (!allowed.includes(String(status || '').toLowerCase())) {
    return res.status(400).json({ message: 'Invalid status' });
  }
  try {
    await pool.query('UPDATE Cause SET status=? WHERE cause_id=?', [status.toLowerCase(), id]);
    await pool.query('INSERT INTO Audit_Log (admin_id, action) VALUES (?, ?)', [
      req.user.user_id, `Set cause #${id} status -> ${status}`,
    ]);
    return res.json({ message: 'Status updated' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.delete('/causes/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  try {
    await pool.query('DELETE FROM Cause WHERE cause_id = ?', [id]);
    await pool.query('INSERT INTO Audit_Log (admin_id, action) VALUES (?, ?)', [
      req.user.user_id, `Deleted cause #${id}`,
    ]);
    return res.json({ message: 'Deleted' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// ---- Events ----
router.get('/events', requireAuth, requireRole('admin'), async (req, res) => {
  const status = (req.query.status || '').toString().trim().toLowerCase();
  const allowed = ['pending', 'approved', 'rejected'];
  const where = allowed.includes(status) ? 'WHERE e.status = ?' : '';
  const params = allowed.includes(status) ? [status] : [];
  try {
    const [rows] = await pool.query(
      `SELECT
         e.event_id AS id, e.ngo_id, n.name AS ngo_name,
         e.title, e.description, e.location,
         e.start_datetime, e.end_datetime, e.status
       FROM Event e
       JOIN NGO n ON n.ngo_id = e.ngo_id
       ${where}
       ORDER BY e.created_at DESC
       LIMIT 1000`,
      params
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.patch('/events/:id/status', requireAuth, requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;
  const allowed = ['pending', 'approved', 'rejected'];
  if (!allowed.includes(String(status || '').toLowerCase())) {
    return res.status(400).json({ message: 'Invalid status' });
  }
  try {
    await pool.query('UPDATE Event SET status=? WHERE event_id=?', [status.toLowerCase(), id]);
    await pool.query('INSERT INTO Audit_Log (admin_id, action) VALUES (?, ?)', [
      req.user.user_id, `Set event #${id} status -> ${status}`,
    ]);
    return res.json({ message: 'Status updated' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// ---- Donations ----
router.get('/donations', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const search = (req.query.search || '').toString().trim();
    const like = `%${search}%`;
    const [rows] = await pool.query(
      `SELECT
         d.donation_id, d.amount, d.donation_date,
         u.name AS donor_name, u.email AS donor_email,
         c.title AS cause_title
       FROM Donation d
       JOIN Users u ON u.user_id = d.user_id
       LEFT JOIN Donation_Cause dc ON dc.donation_id = d.donation_id
       LEFT JOIN Cause c ON c.cause_id = dc.cause_id
       ${search ? 'WHERE u.email LIKE ? OR u.name LIKE ? OR c.title LIKE ?' : ''}
       ORDER BY d.donation_date DESC
       LIMIT 300`,
      search ? [like, like, like] : []
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.put('/donations/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  const { amount } = req.body;
  try {
    await pool.query('UPDATE Donation SET amount=? WHERE donation_id=?', [Number(amount), id]);
    await pool.query('UPDATE Donation_Cause SET amount_allocated=? WHERE donation_id=?', [Number(amount), id]);
    await pool.query('INSERT INTO Audit_Log (admin_id, action) VALUES (?, ?)', [
      req.user.user_id, `Updated donation #${id} amount -> ${amount}`,
    ]);
    return res.json({ message: 'Donation updated' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.delete('/donations/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  try {
    await pool.query('DELETE FROM Donation_Cause WHERE donation_id=?', [id]);
    await pool.query('DELETE FROM Donation WHERE donation_id=?', [id]);
    await pool.query('INSERT INTO Audit_Log (admin_id, action) VALUES (?, ?)', [
      req.user.user_id, `Deleted donation #${id}`,
    ]);
    return res.json({ message: 'Donation deleted' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// ---- Ops — combined query endpoint ----
router.get('/ops', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const type = String(req.query.type || '').toLowerCase();
    const ngo_id = req.query.ngo_id ? Number(req.query.ngo_id) : null;
    const q = String(req.query.q || '').trim();
    const minRating = req.query.minRating ? Number(req.query.minRating) : null;

    if (!type) return res.status(400).json({ message: 'type is required' });

    if (type === 'feedback') {
      const where = [];
      const params = [];
      if (ngo_id) { where.push('f.ngo_id = ?'); params.push(ngo_id); }
      if (minRating && !Number.isNaN(minRating)) { where.push('f.rating >= ?'); params.push(minRating); }
      if (q) {
        where.push('(u.name LIKE ? OR u.email LIKE ? OR f.message LIKE ? OR n.name LIKE ?)');
        const like = `%${q}%`;
        params.push(like, like, like, like);
      }

      const [rows] = await pool.query(
        `SELECT
           f.feedback_id, f.rating, f.message, f.timestamp,
           n.ngo_id, n.name AS ngo_name,
           u.user_id, u.name AS user_name, u.email AS user_email
         FROM Feedback f
         JOIN Users u ON u.user_id = f.user_id
         JOIN NGO n ON n.ngo_id = f.ngo_id
         ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
         ORDER BY f.timestamp DESC
         LIMIT 500`,
        params
      );
      return res.json({ items: rows });
    }

    if (type === 'volunteers') {
      const where = [];
      const params = [];
      if (ngo_id) { where.push('v.primary_ngo_id = ?'); params.push(ngo_id); }
      if (q) {
        where.push('(u.name LIKE ? OR u.email LIKE ? OR v.skill LIKE ? OR v.availability LIKE ?)');
        const like = `%${q}%`;
        params.push(like, like, like, like);
      }

      const [rows] = await pool.query(
        `SELECT
           v.volunteer_id, v.skill, v.availability, v.primary_ngo_id,
           u.user_id, u.name AS user_name, u.email AS user_email
         FROM Volunteer v
         JOIN Users u ON u.user_id = v.user_id
         ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
         ORDER BY v.volunteer_id DESC
         LIMIT 500`,
        params
      );
      return res.json({ items: rows });
    }

    return res.status(400).json({ message: 'Invalid type' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.patch('/ops', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const type = String(req.body.type || '').toLowerCase();

    if (type === 'volunteer_primary_ngo') {
      const volunteer_id = Number(req.body.volunteer_id);
      const primary_ngo_id = (req.body.primary_ngo_id === null || req.body.primary_ngo_id === '' || typeof req.body.primary_ngo_id === 'undefined')
        ? null
        : Number(req.body.primary_ngo_id);

      if (!volunteer_id) return res.status(400).json({ message: 'volunteer_id required' });

      if (primary_ngo_id) {
        const [[ngo]] = await pool.query('SELECT ngo_id FROM NGO WHERE ngo_id=? LIMIT 1', [primary_ngo_id]);
        if (!ngo) return res.status(404).json({ message: 'NGO not found' });
      }

      await pool.query('UPDATE Volunteer SET primary_ngo_id=? WHERE volunteer_id=?', [primary_ngo_id, volunteer_id]);
      await pool.query('INSERT INTO Audit_Log (admin_id, action) VALUES (?, ?)', [
        req.user.user_id,
        `Set volunteer #${volunteer_id} primary_ngo_id -> ${primary_ngo_id === null ? 'NULL' : primary_ngo_id}`,
      ]);

      return res.json({ message: 'Volunteer updated' });
    }

    return res.status(400).json({ message: 'Invalid type' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// ---- Desk (admin_volunteers.html) ----
router.get('/desk', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const kind = String(req.query.kind || '').toLowerCase();
    const ngo_id = req.query.ngo_id ? Number(req.query.ngo_id) : null;
    const q = String(req.query.q || '').trim();

    if (!kind) return res.status(400).json({ message: 'kind is required' });

    if (kind === 'volunteers') {
      const where = [];
      const params = [];
      if (ngo_id) { where.push('v.primary_ngo_id = ?'); params.push(ngo_id); }
      if (q) {
        const like = `%${q}%`;
        where.push('(u.name LIKE ? OR u.email LIKE ? OR v.skill LIKE ? OR v.availability LIKE ? OR n.name LIKE ?)');
        params.push(like, like, like, like, like);
      }

      const [rows] = await pool.query(
        `SELECT
           v.volunteer_id,
           u.name AS user_name, u.email AS user_email,
           n.name AS ngo_name,
           v.skill AS skills, v.availability
         FROM Volunteer v
         JOIN Users u ON u.user_id = v.user_id
         LEFT JOIN NGO n ON n.ngo_id = v.primary_ngo_id
         ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
         ORDER BY v.volunteer_id DESC
         LIMIT 500`,
        params
      );
      return res.json(rows);
    }

    return res.status(400).json({ message: 'Invalid kind' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// ---- NGO Approval ----
router.get('/ngos', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const status = (req.query.status || '').toLowerCase();
    const allowed = ['pending', 'approved', 'rejected'];
    const where  = allowed.includes(status) ? 'WHERE n.status = ?' : '';
    const params = allowed.includes(status) ? [status] : [];

    const [rows] = await pool.query(
      `SELECT
         n.ngo_id AS id,
         n.name,
         n.description,
         n.phone,
         n.city,
         n.website,
         n.contact_email,
         n.status,
         n.created_at,
         (SELECT COUNT(*) FROM Staff s2 WHERE s2.ngo_id = n.ngo_id) AS staff_count,
         u.name  AS registered_by,
         u.email AS staff_email
       FROM NGO n
       LEFT JOIN Staff s ON s.ngo_id = n.ngo_id
         AND s.staff_id = (SELECT MIN(s3.staff_id) FROM Staff s3 WHERE s3.ngo_id = n.ngo_id)
       LEFT JOIN Users u ON u.user_id = s.user_id
       ${where}
       ORDER BY n.created_at DESC`,
      params
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.patch('/ngos/:id/status', requireAuth, requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;
  const allowed = ['pending', 'approved', 'rejected'];
  if (!allowed.includes(String(status || '').toLowerCase())) {
    return res.status(400).json({ message: 'Invalid status. Must be pending, approved, or rejected.' });
  }
  try {
    const [result] = await pool.query('UPDATE NGO SET status=? WHERE ngo_id=?', [status.toLowerCase(), id]);
    if (!result.affectedRows) return res.status(404).json({ message: 'NGO not found' });

    await pool.query('INSERT INTO Audit_Log (admin_id, action) VALUES (?, ?)', [
      req.user.user_id, `Set NGO #${id} status -> ${status}`,
    ]);
    return res.json({ message: `NGO ${status}` });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;
