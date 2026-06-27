const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole, getStaffContext } = require('./middleware');

const router = express.Router();

async function assertVolunteerBelongsToNgo(volunteer_id, ngo_id) {
  const [[vol]] = await pool.query('SELECT primary_ngo_id FROM Volunteer WHERE volunteer_id=? LIMIT 1', [volunteer_id]);
  if (!vol) return 'not_found';
  if (Number(vol.primary_ngo_id) === Number(ngo_id)) return null;
  const [[ok]] = await pool.query(
    'SELECT 1 AS ok FROM Volunteer_NGO WHERE volunteer_id=? AND ngo_id=? LIMIT 1',
    [volunteer_id, ngo_id]
  ).catch(() => [[null]]);
  return ok ? null : 'forbidden';
}

router.get('/me', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found. Assign this staff to an NGO in Staff table.' });

    const [[ngo]] = await pool.query('SELECT ngo_id, name FROM NGO WHERE ngo_id=?', [ctx.ngo_id]);
    return res.json({ staff_id: ctx.staff_id, ngo });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/ngos', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const { name, description, phone, city, website, contact_email } = req.body;
    if (!name || !description) return res.status(400).json({ message: 'name and description are required' });

    const [ngoRes] = await pool.query(
      'INSERT INTO NGO (name, description, phone, city, website, contact_email) VALUES (?, ?, ?, ?, ?, ?)',
      [name.trim(), description.trim(), phone || null, city || null,
       website ? website.trim() : null,
       contact_email ? contact_email.trim().toLowerCase() : null]
    );
    const ngoId = ngoRes.insertId;

    const [[existing]] = await pool.query('SELECT staff_id FROM Staff WHERE user_id = ? LIMIT 1', [req.user.user_id]);
    if (existing) {
      await pool.query('UPDATE Staff SET ngo_id = ? WHERE user_id = ?', [ngoId, req.user.user_id]);
    } else {
      await pool.query('INSERT INTO Staff (user_id, ngo_id) VALUES (?, ?)', [req.user.user_id, ngoId]);
    }

    return res.status(201).json({ message: 'NGO created and submitted for admin approval', ngo_id: ngoId });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/join-ngo', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const { ngo_id } = req.body;
    if (!ngo_id) return res.status(400).json({ message: 'ngo_id required' });

    const [[ngo]] = await pool.query('SELECT ngo_id, name FROM NGO WHERE ngo_id=? LIMIT 1', [Number(ngo_id)]);
    if (!ngo) return res.status(404).json({ message: 'NGO not found' });

    const [[existing]] = await pool.query('SELECT staff_id FROM Staff WHERE user_id=? LIMIT 1', [req.user.user_id]);
    if (existing) {
      await pool.query('UPDATE Staff SET ngo_id=? WHERE user_id=?', [Number(ngo_id), req.user.user_id]);
    } else {
      await pool.query('INSERT INTO Staff (user_id, ngo_id) VALUES (?, ?)', [req.user.user_id, Number(ngo_id)]);
    }

    return res.json({ message: 'Assigned to NGO', ngo });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/feedbacks', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found (assign NGO first).' });

    const [rows] = await pool.query(
      `SELECT
         f.feedback_id AS id,
         f.timestamp,
         f.rating,
         f.message,
         u.name  AS user_name,
         u.email AS user_email,
         u.role  AS user_role
       FROM Feedback f
       LEFT JOIN Users u ON u.user_id = f.user_id
       WHERE f.ngo_id = ?
       ORDER BY f.timestamp DESC
       LIMIT 300`,
      [ctx.ngo_id]
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/volunteers', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found (assign NGO first).' });

    const [rows] = await pool.query(
      `SELECT v.volunteer_id AS id, u.name, v.skill, v.availability
       FROM Volunteer v
       JOIN Users u ON u.user_id = v.user_id
       WHERE v.primary_ngo_id = ?
       ORDER BY u.name
       LIMIT 500`,
      [ctx.ngo_id]
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// ---- Events ----
router.post('/events', requireAuth, requireRole('staff'), async (req, res) => {
  const { title, description, location, start_datetime, end_datetime } = req.body;
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found. Register or join an NGO first.' });
    if (!title || !title.toString().trim()) return res.status(400).json({ message: 'Event title is required.' });
    if (!start_datetime) return res.status(400).json({ message: 'Start date/time is required.' });

    const start = new Date(start_datetime);
    if (Number.isNaN(start.getTime())) return res.status(400).json({ message: 'Invalid start date/time.' });

    if (end_datetime) {
      const end = new Date(end_datetime);
      if (Number.isNaN(end.getTime())) return res.status(400).json({ message: 'Invalid end date/time.' });
      if (end <= start) return res.status(400).json({ message: 'End date/time must be after start date/time.' });
    }

    const [r] = await pool.query(
      `INSERT INTO Event (ngo_id, title, description, location, start_datetime, end_datetime, status, created_by_staff_id)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [ctx.ngo_id, title.trim(), description || null, location || null,
       start_datetime, end_datetime || null, ctx.staff_id]
    );
    return res.status(201).json({ message: 'Event submitted for approval', id: r.insertId });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/events', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found (assign NGO first).' });

    const [rows] = await pool.query(
      `SELECT event_id AS id, title, description, location, start_datetime, end_datetime, status
       FROM Event
       WHERE ngo_id=?
       ORDER BY created_at DESC`,
      [ctx.ngo_id]
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// Per-event volunteer assignment routes
router.get('/events/:eventId/volunteers', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found (assign NGO first).' });

    const eventId = Number(req.params.eventId);
    if (!eventId) return res.status(400).json({ message: 'Invalid eventId' });

    const [[ev]] = await pool.query('SELECT ngo_id FROM Event WHERE event_id=? LIMIT 1', [eventId]);
    if (!ev) return res.status(404).json({ message: 'Event not found' });
    if (Number(ev.ngo_id) !== Number(ctx.ngo_id)) return res.status(403).json({ message: 'Forbidden' });

    const [rows] = await pool.query(
      `SELECT ve.event_id, ve.volunteer_id, ve.task, ve.shift, ve.assigned_at,
              u.name AS volunteer_name, u.email AS volunteer_email, v.skill AS volunteer_skill
       FROM Volunteer_Event ve
       JOIN Volunteer v ON v.volunteer_id = ve.volunteer_id
       JOIN Users u ON u.user_id = v.user_id
       WHERE ve.event_id = ?
       ORDER BY ve.assigned_at DESC`,
      [eventId]
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/events/:eventId/volunteers', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found (assign NGO first).' });

    const eventId = Number(req.params.eventId);
    const volunteer_id = Number(req.body.volunteer_id);
    const task = (req.body.task || '').toString().trim();
    const shift = (req.body.shift || '').toString().trim();

    if (!eventId || !volunteer_id || !task) {
      return res.status(400).json({ message: 'eventId, volunteer_id, and task are required' });
    }

    const [[ev]] = await pool.query('SELECT ngo_id FROM Event WHERE event_id=? LIMIT 1', [eventId]);
    if (!ev) return res.status(404).json({ message: 'Event not found' });
    if (Number(ev.ngo_id) !== Number(ctx.ngo_id)) return res.status(403).json({ message: 'Forbidden' });

    const volCheck = await assertVolunteerBelongsToNgo(volunteer_id, ctx.ngo_id);
    if (volCheck === 'not_found') return res.status(404).json({ message: 'Volunteer not found' });
    if (volCheck === 'forbidden')  return res.status(403).json({ message: 'Volunteer is not registered with your NGO' });

    await pool.query(
      `INSERT INTO Volunteer_Event (event_id, volunteer_id, task, shift)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE task=VALUES(task), shift=VALUES(shift)`,
      [eventId, volunteer_id, task, shift || null]
    );
    return res.status(201).json({ message: 'Volunteer assigned' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.delete('/events/:eventId/volunteers/:volunteerId', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found (assign NGO first).' });

    const eventId = Number(req.params.eventId);
    const volunteerId = Number(req.params.volunteerId);
    if (!eventId || !volunteerId) return res.status(400).json({ message: 'Invalid ids' });

    const [[ev]] = await pool.query('SELECT ngo_id FROM Event WHERE event_id=? LIMIT 1', [eventId]);
    if (!ev) return res.status(404).json({ message: 'Event not found' });
    if (Number(ev.ngo_id) !== Number(ctx.ngo_id)) return res.status(403).json({ message: 'Forbidden' });

    await pool.query('DELETE FROM Volunteer_Event WHERE event_id=? AND volunteer_id=?', [eventId, volunteerId]);
    return res.json({ message: 'Assignment removed' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// ---- Causes ----
router.post('/causes', requireAuth, requireRole('staff'), async (req, res) => {
  const { title, description, goal_amount, category, start_date, end_date } = req.body;
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found. Register or join an NGO first.' });
    if (!title || !title.toString().trim()) return res.status(400).json({ message: 'Cause title is required.' });

    const goal = Number(goal_amount);
    if (!goal || goal <= 0) return res.status(400).json({ message: 'Goal amount must be a positive number.' });

    if (start_date && end_date) {
      if (new Date(end_date) <= new Date(start_date)) {
        return res.status(400).json({ message: 'End date must be after start date.' });
      }
    }

    const [r] = await pool.query(
      `INSERT INTO Cause (ngo_id, title, description, goal_amount, category, start_date, end_date, status, created_by_staff_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [ctx.ngo_id, title.trim(), description || null, goal,
       category || null, start_date || null, end_date || null, ctx.staff_id]
    );
    return res.status(201).json({ message: 'Cause submitted for approval', id: r.insertId });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/causes', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found (assign NGO first).' });

    const [rows] = await pool.query(
      `SELECT cause_id AS id, title, description, goal_amount, category, start_date, end_date, status
       FROM Cause
       WHERE ngo_id=?
       ORDER BY cause_id DESC`,
      [ctx.ngo_id]
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// ---- Flat event-assignment API (used by volunteers.html) ----
router.get('/event-assignments', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found (assign NGO first).' });

    const eventId = req.query.event_id ? Number(req.query.event_id) : null;
    const params = [ctx.ngo_id];
    let eventFilter = '';
    if (eventId) { eventFilter = 'AND ve.event_id = ?'; params.push(eventId); }

    const [rows] = await pool.query(
      `SELECT
         CONCAT(ve.event_id, '_', ve.volunteer_id) AS assignment_id,
         ve.event_id, ve.volunteer_id, ve.task, ve.shift, ve.assigned_at,
         e.title AS event_title,
         u.name AS volunteer_name, u.email AS volunteer_email, v.skill AS volunteer_skill
       FROM Volunteer_Event ve
       JOIN Event e ON e.event_id = ve.event_id
       JOIN Volunteer v ON v.volunteer_id = ve.volunteer_id
       JOIN Users u ON u.user_id = v.user_id
       WHERE e.ngo_id = ? ${eventFilter}
       ORDER BY ve.assigned_at DESC
       LIMIT 500`,
      params
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/event-assignments', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found (assign NGO first).' });

    const event_id = Number(req.body.event_id);
    const volunteer_id = Number(req.body.volunteer_id);
    const task = (req.body.task || '').toString().trim();
    const shift = (req.body.shift || '').toString().trim();

    if (!event_id || !volunteer_id || !task) {
      return res.status(400).json({ message: 'event_id, volunteer_id, and task are required' });
    }

    const [[ev]] = await pool.query('SELECT ngo_id FROM Event WHERE event_id=? LIMIT 1', [event_id]);
    if (!ev) return res.status(404).json({ message: 'Event not found' });
    if (Number(ev.ngo_id) !== Number(ctx.ngo_id)) return res.status(403).json({ message: 'Forbidden' });

    const volCheck = await assertVolunteerBelongsToNgo(volunteer_id, ctx.ngo_id);
    if (volCheck === 'not_found') return res.status(404).json({ message: 'Volunteer not found' });
    if (volCheck === 'forbidden')  return res.status(403).json({ message: 'Volunteer is not registered with your NGO' });

    await pool.query(
      `INSERT INTO Volunteer_Event (event_id, volunteer_id, task, shift)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE task=VALUES(task), shift=VALUES(shift)`,
      [event_id, volunteer_id, task, shift || null]
    );

    return res.status(201).json({ message: 'Volunteer assigned', assignment_id: `${event_id}_${volunteer_id}` });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.delete('/event-assignments/:assignmentId', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const ctx = await getStaffContext(req.user.user_id);
    if (!ctx) return res.status(404).json({ message: 'Staff record not found (assign NGO first).' });

    const parts = String(req.params.assignmentId || '').split('_');
    if (parts.length !== 2) return res.status(400).json({ message: 'Invalid assignment_id format' });

    const eventId = Number(parts[0]);
    const volunteerId = Number(parts[1]);
    if (!eventId || !volunteerId) return res.status(400).json({ message: 'Invalid assignment_id' });

    const [[ev]] = await pool.query('SELECT ngo_id FROM Event WHERE event_id=? LIMIT 1', [eventId]);
    if (!ev) return res.status(404).json({ message: 'Event not found' });
    if (Number(ev.ngo_id) !== Number(ctx.ngo_id)) return res.status(403).json({ message: 'Forbidden' });

    await pool.query('DELETE FROM Volunteer_Event WHERE event_id=? AND volunteer_id=?', [eventId, volunteerId]);
    return res.json({ message: 'Assignment removed' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// ---- NGO Donations Total ----
router.get('/ngo-donations-total', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const staff = await getStaffContext(req.user.user_id);
    if (!staff) return res.status(404).json({ message: 'Staff record not found (assign NGO first).' });

    const [[row]] = await pool.query(
      `SELECT COALESCE(SUM(dc.amount_allocated), 0) AS total_collected
       FROM Donation_Cause dc
       JOIN Cause c ON c.cause_id = dc.cause_id
       WHERE c.ngo_id = ? AND c.status='approved'`,
      [staff.ngo_id]
    );
    return res.json({ total_collected: row?.total_collected ?? 0 });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// ---- Server-side activity log (replaces localStorage) ----
router.post('/activity-log', requireAuth, requireRole('staff'), async (req, res) => {
  const { action } = req.body;
  if (!action || !String(action).trim()) return res.status(400).json({ message: 'action is required' });
  try {
    await pool.query(
      'INSERT INTO Staff_Activity (staff_user_id, action) VALUES (?, ?)',
      [req.user.user_id, String(action).trim().slice(0, 500)]
    );
    return res.status(201).json({ message: 'Activity logged' });
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/activity-log', requireAuth, requireRole('staff'), async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT action, logged_at FROM Staff_Activity
       WHERE staff_user_id = ?
       ORDER BY logged_at DESC
       LIMIT 50`,
      [req.user.user_id]
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;
