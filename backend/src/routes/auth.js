import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import pool from '../db/index.js';

function hashOtp(code) {
  return crypto.createHash('sha256').update(code).digest('hex');
}

function setAuthCookie(res, token) {
  const maxAge = 7 * 24 * 60 * 60 * 1000;
  res.cookie('np_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge,
    path: '/',
  });
}
import { signToken, signPhoneVerifiedToken, verifyPhoneVerifiedToken, authenticate } from '../middleware/auth.js';
import { otpRateLimit, loginRateLimit, signupRateLimit, passwordResetLimiter } from '../middleware/rateLimiter.js';
import { sendSMS, generateOTP } from '../services/twilio.js';
import { sendPasswordResetEmail, sendWelcomeEmail } from '../services/email.js';

const router = Router();

const phoneSchema = z.string().regex(/^\+?[1-9]\d{9,14}$/, 'Invalid phone number');
const otpSchema = z.string().length(6).regex(/^\d{6}$/, 'OTP must be 6 digits');
const passwordSchema = z.string().min(8, 'Password must be at least 8 characters');
const emailSchema = z.string().email('Invalid email address');

// POST /api/v1/auth/otp/send
router.post('/otp/send', otpRateLimit, async (req, res) => {
  const parsed = z.object({ phone: phoneSchema }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { phone } = parsed.data;
  const normalizedPhone = phone.startsWith('+') ? phone : `+1${phone}`;

  // Check rate limit in DB: max 3 per hour
  const { rows: recent } = await pool.query(
    `SELECT COUNT(*) FROM otp_codes WHERE phone = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
    [normalizedPhone]
  );
  if (parseInt(recent[0].count) >= 3) {
    return res.status(429).json({ error: 'Too many OTP requests. Please wait before requesting another.' });
  }

  const code = generateOTP();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  await pool.query(
    'INSERT INTO otp_codes (phone, code, expires_at) VALUES ($1, $2, $3)',
    [normalizedPhone, hashOtp(code), expiresAt]
  );

  await sendSMS(normalizedPhone, `Your NovaPickle verification code is: ${code}. Expires in 10 minutes.`);

  res.json({ message: 'OTP sent', phone: normalizedPhone });
});

// POST /api/v1/auth/otp/verify
router.post('/otp/verify', loginRateLimit, async (req, res) => {
  const parsed = z.object({ phone: phoneSchema, code: otpSchema }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { phone, code } = parsed.data;
  const normalizedPhone = phone.startsWith('+') ? phone : `+1${phone}`;

  const { rows } = await pool.query(
    `SELECT * FROM otp_codes WHERE phone = $1 AND code = $2 AND used = false AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [normalizedPhone, hashOtp(code)]
  );

  if (!rows[0]) return res.status(400).json({ error: 'Invalid or expired OTP code.' });

  await pool.query('UPDATE otp_codes SET used = true WHERE id = $1', [rows[0].id]);

  // Check if user already exists
  const { rows: users } = await pool.query('SELECT * FROM users WHERE phone = $1', [normalizedPhone]);
  if (users[0]) {
    if (users[0].is_banned) return res.status(403).json({ error: 'Account suspended.' });
    const otpToken = signToken(users[0].id);
    setAuthCookie(res, otpToken);
    return res.json({
      token: otpToken,
      user: {
        id: users[0].id,
        firstName: users[0].first_name,
        lastName: users[0].last_name,
        email: users[0].email,
        phone: users[0].phone,
        playerType: users[0].player_type,
        skillLevel: users[0].skill_level,
        anyCourtSelected: users[0].any_court,
        anyDoubles: users[0].any_doubles,
        age: users[0].age,
        gender: users[0].gender,
        isAdmin: users[0].is_admin,
      },
      isNewUser: false,
    });
  }

  // New user — return phone_verified_token for signup
  const phoneVerifiedToken = signPhoneVerifiedToken(normalizedPhone);
  res.json({ phoneVerifiedToken, isNewUser: true, phone: normalizedPhone });
});

// POST /api/v1/auth/signup
router.post('/signup', signupRateLimit, async (req, res) => {
  const schema = z.object({
    email: emailSchema,
    password: passwordSchema,
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
    playerType: z.enum(['singles', 'doubles', 'both']),
    skillLevel: z.enum(['beginner', 'intermediate', 'advanced', 'pro']),
    courtIds: z.array(z.string().uuid()).min(0),
    anyCourtSelected: z.boolean().default(false),
    anyDoubles: z.boolean().default(false),
    age: z.number().int().min(13).max(100).optional(),
    gender: z.enum(['male', 'female', 'non-binary', 'prefer-not-to-say']).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { email, password, firstName, lastName, playerType, skillLevel, courtIds, anyCourtSelected, anyDoubles, age, gender } = parsed.data;

  // Validate: need at least 3 courts OR anyCourtSelected
  if (!anyCourtSelected && courtIds.length < 3) {
    return res.status(400).json({ error: 'Please select at least 3 preferred courts or check "Any Court".' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: emailCheck } = await client.query('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
    if (emailCheck.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'An account already exists with this email.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const { rows } = await client.query(
      `INSERT INTO users (first_name, last_name, email, password_hash, player_type, skill_level, any_court, any_doubles, age, gender)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [firstName, lastName, email.toLowerCase(), passwordHash, playerType, skillLevel, anyCourtSelected, anyDoubles, age || null, gender || null]
    );
    const user = rows[0];

    // Insert preferred courts
    const effectiveCourtIds = anyCourtSelected
      ? (await client.query('SELECT id FROM courts WHERE is_private = false AND verified = true')).rows.map((r) => r.id)
      : courtIds;

    for (const courtId of effectiveCourtIds) {
      await client.query(
        'INSERT INTO user_courts (user_id, court_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [user.id, courtId]
      );
    }

    await client.query('COMMIT');

    await sendWelcomeEmail(email, firstName).catch(() => {});

    const signupToken = signToken(user.id);
    setAuthCookie(res, signupToken);
    res.status(201).json({
      token: signupToken,
      user: {
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        phone: user.phone,
        playerType: user.player_type,
        skillLevel: user.skill_level,
        anyCourtSelected: user.any_court,
        anyDoubles: user.any_doubles,
        age: user.age,
        gender: user.gender,
        isAdmin: user.is_admin,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Signup error:', err);
    res.status(500).json({ error: 'Account creation failed. Please try again.' });
  } finally {
    client.release();
  }
});

// POST /api/v1/auth/login/email
router.post('/login/email', loginRateLimit, async (req, res) => {
  const parsed = z.object({ email: emailSchema, password: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { email, password } = parsed.data;
  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);

  if (!rows[0]) return res.status(401).json({ error: 'Invalid email or password.' });
  if (rows[0].is_banned) return res.status(403).json({ error: 'Account suspended.' });

  const valid = await bcrypt.compare(password, rows[0].password_hash);
  if (!valid) return res.status(401).json({ error: 'Invalid email or password.' });

  const emailToken = signToken(rows[0].id);
  setAuthCookie(res, emailToken);
  res.json({
    token: emailToken,
    user: {
      id: rows[0].id,
      firstName: rows[0].first_name,
      lastName: rows[0].last_name,
      email: rows[0].email,
      phone: rows[0].phone,
      playerType: rows[0].player_type,
      skillLevel: rows[0].skill_level,
      anyCourtSelected: rows[0].any_court,
      anyDoubles: rows[0].any_doubles,
      age: rows[0].age,
      gender: rows[0].gender,
      isAdmin: rows[0].is_admin,
    },
  });
});

// POST /api/v1/auth/forgot-password
router.post('/forgot-password', passwordResetLimiter, async (req, res) => {
  const parsed = z.object({ email: emailSchema }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { email } = parsed.data;
  const { rows } = await pool.query('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);

  // Always return success to prevent email enumeration
  if (rows[0]) {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    await pool.query(
      'INSERT INTO password_resets (user_id, token, expires_at) VALUES ($1, $2, $3)',
      [rows[0].id, token, expiresAt]
    );
    await sendPasswordResetEmail(email, token).catch(() => {});
  }

  res.json({ message: 'If an account exists with that email, a reset link has been sent.' });
});

// POST /api/v1/auth/reset-password
router.post('/reset-password', passwordResetLimiter, async (req, res) => {
  const parsed = z.object({ token: z.string(), password: passwordSchema }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { token, password } = parsed.data;
  const { rows } = await pool.query(
    'SELECT * FROM password_resets WHERE token = $1 AND used = false AND expires_at > NOW()',
    [token]
  );

  if (!rows[0]) return res.status(400).json({ error: 'Invalid or expired reset link.' });

  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, rows[0].user_id]);
  await pool.query('UPDATE password_resets SET used = true WHERE id = $1', [rows[0].id]);

  res.json({ message: 'Password reset successfully.' });
});

// GET /api/v1/auth/me
router.get('/me', authenticate, async (req, res) => {
  try {
    const { rows: courts } = await pool.query(
      'SELECT c.* FROM courts c JOIN user_courts uc ON uc.court_id = c.id WHERE uc.user_id = $1',
      [req.user.id]
    );

    const { rows: team } = await pool.query(`
      SELECT dt.*, u1.first_name || ' ' || u1.last_name as p1_name, u2.first_name || ' ' || u2.last_name as p2_name
      FROM doubles_teams dt
      JOIN users u1 ON u1.id = dt.player1_id JOIN users u2 ON u2.id = dt.player2_id
      WHERE (dt.player1_id = $1 OR dt.player2_id = $1) AND dt.active = true
      LIMIT 1
    `, [req.user.id]);

    res.json({
      id: req.user.id,
      firstName: req.user.first_name,
      lastName: req.user.last_name,
      email: req.user.email,
      phone: req.user.phone,
      playerType: req.user.player_type,
      skillLevel: req.user.skill_level,
      anyCourtSelected: req.user.any_court,
      anyDoubles: req.user.any_doubles,
      age: req.user.age,
      gender: req.user.gender,
      isAdmin: req.user.is_admin,
      courts: courts || [],
      doublesTeam: team[0] || null,
    });
  } catch (err) {
    console.error('/auth/me error:', err.message);
    // Return minimal user data from JWT so the session isn't killed by a DB hiccup
    res.json({
      id: req.user.id,
      firstName: req.user.first_name,
      lastName: req.user.last_name,
      email: req.user.email,
      phone: req.user.phone,
      playerType: req.user.player_type,
      skillLevel: req.user.skill_level,
      anyCourtSelected: req.user.any_court,
      anyDoubles: req.user.any_doubles,
      age: req.user.age,
      gender: req.user.gender,
      isAdmin: req.user.is_admin,
      courts: [],
      doublesTeam: null,
    });
  }
});

// POST /api/v1/auth/logout
router.post('/logout', (_req, res) => {
  res.clearCookie('np_token', { path: '/' });
  res.json({ message: 'Logged out' });
});

export default router;
