// Admin-only report endpoints — mounted at /api (legacy paths kept for frontend compat)
const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('./middleware');

const router = express.Router();

router.get('/stats', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const [[stats]] = await pool.query(`
      SELECT
        COALESCE(SUM(amount), 0) AS totalFundsRaised,
        (SELECT COUNT(*) FROM Volunteer) AS activevolunteers,
        COALESCE(MAX(amount), 0) AS highestDonation
      FROM Donation
    `);
    return res.json(stats);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/audit', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        a.log_id AS id,
        a.timestamp,
        a.admin_id AS actorId,
        u.name AS actorName,
        'ADMIN' AS actionType,
        a.action AS actionDetails
      FROM Audit_Log a
      LEFT JOIN Users u ON u.user_id = a.admin_id
      ORDER BY a.timestamp DESC
      LIMIT 100
    `);
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/category_breakdown', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        COALESCE(c.category, 'Uncategorized') AS categoryName,
        COUNT(*) AS transactionCount,
        COALESCE(SUM(dc.amount_allocated), 0) AS totalAmount,
        COALESCE(AVG(dc.amount_allocated), 0) AS avgDonation
      FROM Donation_Cause dc
      JOIN Cause c ON c.cause_id = dc.cause_id
      GROUP BY COALESCE(c.category, 'Uncategorized')
      ORDER BY totalAmount DESC
    `);
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// Monthly donation trend — 12 rolling months
router.get('/donation-trends', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        DATE_FORMAT(donation_date, '%Y-%m') AS month,
        COUNT(*) AS count,
        COALESCE(SUM(amount), 0) AS total
      FROM Donation
      WHERE donation_date >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
      GROUP BY DATE_FORMAT(donation_date, '%Y-%m')
      ORDER BY month ASC
    `);
    return res.json(rows);
  } catch (e) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;
