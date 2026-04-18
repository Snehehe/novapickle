import { Router } from 'express';
import pool from '../db/index.js';
import { authenticate } from '../middleware/auth.js';
import { getCurrentTournament, getActiveBanner } from '../services/tournament.js';

const router = Router();

// GET /api/v1/tournament/current
router.get('/current', authenticate, async (req, res) => {
  const tournament = await getCurrentTournament();
  res.json(tournament);
});

// GET /api/v1/tournament/banner
router.get('/banner', authenticate, async (req, res) => {
  const banner = await getActiveBanner();
  res.json(banner);
});

// POST /api/v1/tournament/:matchId/confirm
router.post('/:matchId/confirm', authenticate, async (req, res) => {
  const { rows: matchRows } = await pool.query(
    'SELECT * FROM matches WHERE id = $1 AND is_tournament = true',
    [req.params.matchId]
  );
  if (!matchRows[0]) return res.status(404).json({ error: 'Tournament match not found' });

  const { rows: slotRows } = await pool.query(`
    SELECT ms.slot_number FROM match_slots ms
    LEFT JOIN doubles_teams dt ON dt.id = ms.team_id
    WHERE ms.match_id = $1 AND (ms.user_id = $2 OR dt.player1_id = $2 OR dt.player2_id = $2)
  `, [req.params.matchId, req.user.id]);

  if (!slotRows[0]) return res.status(403).json({ error: 'You are not in this match' });

  await pool.query(
    `UPDATE match_slots SET confirmed = true, confirmed_at = NOW()
     WHERE match_id = $1 AND slot_number = $2`,
    [req.params.matchId, slotRows[0].slot_number]
  );

  const { rows: bothSlots } = await pool.query(
    'SELECT confirmed FROM match_slots WHERE match_id = $1',
    [req.params.matchId]
  );
  if (bothSlots.every((s) => s.confirmed)) {
    await pool.query(`UPDATE matches SET status = 'confirmed' WHERE id = $1`, [req.params.matchId]);
  }

  res.json({ message: 'Tournament match confirmed' });
});

export default router;
