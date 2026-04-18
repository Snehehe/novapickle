import jwt from 'jsonwebtoken';
import pool from '../db/index.js';

export async function requireAdmin(req, res, next) {
  const token = req.cookies?.np_token
    || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);

  if (!token) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const { rows } = await pool.query(
      'SELECT id, is_admin, is_banned FROM users WHERE id = $1',
      [payload.userId]
    );
    if (!rows[0]) return res.status(401).json({ error: 'User not found' });
    if (rows[0].is_banned) return res.status(403).json({ error: 'Account suspended' });
    if (!rows[0].is_admin) return res.status(403).json({ error: 'Admin access required' });
    req.user = rows[0];
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}
