import jwt from 'jsonwebtoken';
import pool from '../db/index.js';

export async function authenticate(req, res, next) {
  const token = req.cookies?.np_token
    || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);

  if (!token) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const { rows } = await pool.query(
      'SELECT id, first_name, last_name, email, phone, player_type, skill_level, any_court, any_doubles, is_admin, is_banned FROM users WHERE id = $1',
      [payload.userId]
    );
    if (!rows[0]) return res.status(401).json({ error: 'User not found' });
    if (rows[0].is_banned) return res.status(403).json({ error: 'Account suspended' });
    req.user = rows[0];
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function signToken(userId) {
  return jwt.sign({ userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

export function signPhoneVerifiedToken(phone) {
  return jwt.sign({ phoneVerified: phone }, process.env.JWT_SECRET, { expiresIn: '15m' });
}

export function verifyPhoneVerifiedToken(token) {
  const payload = jwt.verify(token, process.env.JWT_SECRET);
  if (!payload.phoneVerified) throw new Error('Not a phone verification token');
  return payload.phoneVerified;
}
