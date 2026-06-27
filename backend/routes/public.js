const express = require('express');
const pool = require('../db');

const router = express.Router();

router.get('/ngos', async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT ngo_id AS id, name FROM NGO WHERE status = 'approved' ORDER BY name"
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/causes', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        c.cause_id AS id,
        c.title,
        n.name AS ngo,
        c.description,
        c.goal_amount AS goal,
        c.status,
        COALESCE(SUM(dc.amount_allocated), 0) AS collected
      FROM Cause c
      JOIN NGO n ON n.ngo_id = c.ngo_id
      LEFT JOIN Donation_Cause dc ON dc.cause_id = c.cause_id
      WHERE c.status = 'approved'
      GROUP BY c.cause_id, c.title, n.name, c.description, c.goal_amount, c.status
      ORDER BY c.cause_id DESC
    `);
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/public-stats', async (req, res) => {
  try {
    const [[row]] = await pool.query(`
      SELECT
        COALESCE((SELECT SUM(amount) FROM Donation), 0) AS totalDonations,
        COALESCE((
          SELECT COUNT(*)
          FROM Cause
          WHERE status='approved'
            AND (start_date IS NULL OR start_date <= CURDATE())
            AND (end_date IS NULL OR end_date >= CURDATE())
        ), 0) AS activecauses,
        COALESCE((SELECT COUNT(*) FROM Users), 0) AS registeredUsers
    `);
    return res.json(row);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/ngos/:ngoId/causes', async (req, res) => {
  try {
    const ngoId = Number(req.params.ngoId);
    if (!ngoId) return res.status(400).json({ message: 'Invalid ngoId' });

    const [rows] = await pool.query(
      `SELECT cause_id AS id, title
       FROM Cause
       WHERE ngo_id = ? AND status = 'approved'
       ORDER BY cause_id DESC`,
      [ngoId]
    );
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/db-health', async (req, res) => {
  try {
    const [r] = await pool.query('SELECT 1 AS ok');
    res.json({ ok: true, result: r });
  } catch (e) {
    res.status(500).json({ ok: false });
  }
});

module.exports = router;
