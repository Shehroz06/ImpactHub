const jwt = require('jsonwebtoken');
const pool = require('../db');

function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Missing token' });

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ message: 'Invalid/expired token' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(String(req.user.role).toLowerCase())) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    return next();
  };
}

async function getStaffContext(userId) {
  const [[row]] = await pool.query(
    'SELECT staff_id, ngo_id FROM Staff WHERE user_id = ? LIMIT 1',
    [userId]
  );
  return row || null;
}

module.exports = { requireAuth, requireRole, getStaffContext };
