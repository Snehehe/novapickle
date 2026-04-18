import { Router } from 'express';
import pool from '../db/index.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

// GET /api/v1/notifications
router.get('/', authenticate, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [req.user.id]
  );
  const unread = rows.filter((n) => !n.read).length;
  res.json({ notifications: rows, unread });
});

// PUT /api/v1/notifications/:id/read
router.put('/:id/read', authenticate, async (req, res) => {
  await pool.query(
    'UPDATE notifications SET read = true WHERE id = $1 AND user_id = $2',
    [req.params.id, req.user.id]
  );
  res.json({ message: 'Marked as read' });
});

// PUT /api/v1/notifications/read-all
router.put('/read-all', authenticate, async (req, res) => {
  await pool.query('UPDATE notifications SET read = true WHERE user_id = $1', [req.user.id]);
  res.json({ message: 'All notifications marked as read' });
});

export default router;
