import { Router } from 'express';
import { z } from 'zod';
import multer from 'multer';
import { join, dirname, extname } from 'path';
import { fileURLToPath } from 'url';
import pool from '../db/index.js';
import { authenticate } from '../middleware/auth.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const router = Router();

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

const storage = multer.diskStorage({
  destination: join(__dirname, '..', '..', 'uploads'),
  filename: (_req, file, cb) => {
    const ext = extname(file.originalname).toLowerCase();
    cb(null, `court_${Date.now()}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = extname(file.originalname).toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTENSIONS.has(ext)) {
      return cb(new Error('Only JPEG, PNG, GIF, and WebP images are allowed'));
    }
    cb(null, true);
  },
});

// GET /api/v1/courts — public courts always visible; private courts only for their owner/admin
router.get('/', async (req, res) => {
  const authHeader = req.headers.authorization;
  let userId = null, isAdmin = false;
  if (req.cookies?.np_token || (authHeader?.startsWith('Bearer '))) {
    try {
      const jwt = await import('jsonwebtoken');
      const token = req.cookies?.np_token || authHeader.slice(7);
      const payload = jwt.default.verify(token, process.env.JWT_SECRET);
      const { rows } = await pool.query('SELECT id, is_admin FROM users WHERE id = $1', [payload.userId]);
      if (rows[0]) { userId = rows[0].id; isAdmin = rows[0].is_admin; }
    } catch { /* unauthenticated — show public courts only */ }
  }
  const { rows } = await pool.query(`
    SELECT c.* FROM courts c
    WHERE c.verified = true
      AND (c.is_private = false OR c.added_by_user_id = $1 OR $2 = true)
    ORDER BY c.name
  `, [userId, isAdmin]);
  res.json(rows);
});

// GET /api/v1/courts/user-courts — user's preferred courts
router.get('/user-courts', authenticate, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT c.* FROM courts c JOIN user_courts uc ON uc.court_id = c.id WHERE uc.user_id = $1`,
    [req.user.id]
  );
  res.json(rows);
});

// GET /api/v1/courts/:id
router.get('/:id', authenticate, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT c.* FROM courts c WHERE c.id = $1 AND (c.is_private = false OR c.added_by_user_id = $2 OR $3 = true)`,
    [req.params.id, req.user.id, req.user.is_admin]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Court not found' });
  res.json(rows[0]);
});

// POST /api/v1/courts/submit — user submits a new court
router.post('/submit', authenticate, upload.single('photo'), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(255),
    address: z.string().optional(),
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    isPrivate: z.coerce.boolean().default(false),
    notes: z.string().max(1000).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { name, address, lat, lng, isPrivate, notes } = parsed.data;
  const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;

  if (isPrivate) {
    // Private courts skip admin approval
    const { rows } = await pool.query(
      `INSERT INTO courts (name, address, lat, lng, image_url, is_private, added_by_user_id, verified)
       VALUES ($1, $2, $3, $4, $5, true, $6, true) RETURNING *`,
      [name, address || null, lat, lng, imageUrl, req.user.id]
    );
    return res.status(201).json({ court: rows[0], pending: false });
  }

  // Public courts go to pending
  const { rows } = await pool.query(
    `INSERT INTO pending_courts (submitted_by_user_id, name, address, lat, lng, image_url, is_private, notes)
     VALUES ($1, $2, $3, $4, $5, $6, false, $7) RETURNING *`,
    [req.user.id, name, address || null, lat, lng, imageUrl, notes || null]
  );
  res.status(201).json({ court: rows[0], pending: true });
});

// PUT /api/v1/courts/user-courts — update user's preferred courts
router.put('/user-courts', authenticate, async (req, res) => {
  const schema = z.object({
    courtIds: z.array(z.string().uuid()).min(0),
    anyCourtSelected: z.boolean().default(false),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { courtIds, anyCourtSelected } = parsed.data;

  if (!anyCourtSelected && courtIds.length < 3) {
    return res.status(400).json({ error: 'Select at least 3 courts or check "Any Court".' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query('UPDATE users SET any_court = $1 WHERE id = $2', [anyCourtSelected, req.user.id]);
    await client.query('DELETE FROM user_courts WHERE user_id = $1', [req.user.id]);

    const effectiveIds = anyCourtSelected
      ? (await client.query('SELECT id FROM courts WHERE is_private = false AND verified = true')).rows.map((r) => r.id)
      : courtIds;

    for (const courtId of effectiveIds) {
      await client.query(
        'INSERT INTO user_courts (user_id, court_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [req.user.id, courtId]
      );
    }

    await client.query('COMMIT');
    res.json({ message: 'Court preferences updated' });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Failed to update courts' });
  } finally {
    client.release();
  }
});

export default router;
