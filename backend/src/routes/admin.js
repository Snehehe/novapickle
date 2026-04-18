import { Router } from 'express';
import { z } from 'zod';
import pool from '../db/index.js';
import { requireAdmin } from '../middleware/admin.js';
import { sendSMS } from '../services/twilio.js';
import { runDailyMatchmaking } from '../services/matchmaking.js';
import { generateTournamentBracket } from '../services/tournament.js';

const router = Router();
router.use(requireAdmin);

// ─── COURTS ──────────────────────────────────────────────────────────────────

router.get('/courts/pending', async (_req, res) => {
  const { rows } = await pool.query(`
    SELECT pc.*, u.first_name || ' ' || u.last_name as submitted_by_name, u.email as submitted_by_email
    FROM pending_courts pc
    JOIN users u ON u.id = pc.submitted_by_user_id
    WHERE pc.status = 'pending'
    ORDER BY pc.created_at DESC
  `);
  res.json(rows);
});

router.put('/courts/:id/approve', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM pending_courts WHERE id = $1 AND status = 'pending'`,
    [req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Pending court not found' });

  const pc = rows[0];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`UPDATE pending_courts SET status = 'approved' WHERE id = $1`, [req.params.id]);
    const { rows: courtRows } = await client.query(
      `INSERT INTO courts (name, address, lat, lng, image_url, is_private, added_by_user_id, verified)
       VALUES ($1, $2, $3, $4, $5, false, $6, true) RETURNING *`,
      [pc.name, pc.address, pc.lat, pc.lng, pc.image_url, pc.submitted_by_user_id]
    );
    await client.query(`
      INSERT INTO user_courts (user_id, court_id)
      SELECT u.id, $1 FROM users u WHERE u.any_court = true ON CONFLICT DO NOTHING
    `, [courtRows[0].id]);
    await client.query(
      `INSERT INTO notifications (user_id, type, message, data) VALUES ($1, 'court_approved', $2, $3)`,
      [pc.submitted_by_user_id, `Your court "${pc.name}" has been approved!`, JSON.stringify({ courtId: courtRows[0].id })]
    );
    await client.query('COMMIT');
    res.json({ message: 'Court approved', court: courtRows[0] });
  } catch {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Failed to approve court' });
  } finally { client.release(); }
});

router.put('/courts/:id/reject', async (req, res) => {
  const parsed = z.object({ notes: z.string().optional() }).safeParse(req.body);
  const notes = parsed.success ? parsed.data.notes : '';
  const { rows } = await pool.query(
    `UPDATE pending_courts SET status = 'rejected', admin_notes = $1 WHERE id = $2 AND status = 'pending' RETURNING *`,
    [notes || null, req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Pending court not found' });
  await pool.query(
    `INSERT INTO notifications (user_id, type, message) VALUES ($1, 'court_rejected', $2)`,
    [rows[0].submitted_by_user_id, `Your court "${rows[0].name}" was not approved.${notes ? ' Note: ' + notes : ''}`]
  );
  res.json({ message: 'Court rejected' });
});

// ─── MATCHES ─────────────────────────────────────────────────────────────────

router.get('/matches', async (req, res) => {
  const { date, status } = req.query;
  let query = `
    SELECT m.id, m.type, m.match_date, m.time_slot, m.status, m.is_tournament,
           c.name as court_name, c.id as court_id,
           ms1.user_id as s1_user_id, ms1.team_id as s1_team_id,
           u1.first_name || ' ' || u1.last_name as s1_name, dt1.team_name as s1_team_name,
           ms2.user_id as s2_user_id, ms2.team_id as s2_team_id,
           u2.first_name || ' ' || u2.last_name as s2_name, dt2.team_name as s2_team_name
    FROM matches m
    JOIN courts c ON c.id = m.court_id
    JOIN match_slots ms1 ON ms1.match_id = m.id AND ms1.slot_number = 1
    JOIN match_slots ms2 ON ms2.match_id = m.id AND ms2.slot_number = 2
    LEFT JOIN users u1 ON u1.id = ms1.user_id
    LEFT JOIN users u2 ON u2.id = ms2.user_id
    LEFT JOIN doubles_teams dt1 ON dt1.id = ms1.team_id
    LEFT JOIN doubles_teams dt2 ON dt2.id = ms2.team_id
    WHERE 1=1
  `;
  const params = [];
  if (date) { query += ` AND m.match_date = $${params.length + 1}`; params.push(date); }
  if (status) { query += ` AND m.status = $${params.length + 1}`; params.push(status); }
  query += ' ORDER BY m.match_date DESC, m.created_at DESC LIMIT 200';
  const { rows } = await pool.query(query, params);
  res.json(rows);
});

// POST /api/v1/admin/matches — manually create a match
router.post('/matches', async (req, res) => {
  const schema = z.object({
    type: z.enum(['singles', 'doubles']),
    courtId: z.string().uuid(),
    matchDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timeSlot: z.string().optional().nullable(),
    slot1UserId: z.string().uuid().optional().nullable(),
    slot2UserId: z.string().uuid().optional().nullable(),
    slot1TeamId: z.string().uuid().optional().nullable(),
    slot2TeamId: z.string().uuid().optional().nullable(),
    isTournament: z.boolean().default(false),
    sendSms: z.boolean().default(true),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { type, courtId, matchDate, timeSlot, slot1UserId, slot2UserId,
          slot1TeamId, slot2TeamId, isTournament, sendSms } = parsed.data;

  // Validate court exists
  const { rows: courtRows } = await pool.query('SELECT id, name FROM courts WHERE id = $1', [courtId]);
  if (!courtRows[0]) return res.status(404).json({ error: 'Court not found' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: matchRows } = await client.query(
      `INSERT INTO matches (type, court_id, match_date, time_slot, status, is_tournament)
       VALUES ($1, $2, $3, $4, 'pending', $5) RETURNING *`,
      [type, courtId, matchDate, timeSlot || null, isTournament]
    );
    const matchId = matchRows[0].id;

    await client.query(
      `INSERT INTO match_slots (match_id, slot_number, user_id, team_id) VALUES ($1, 1, $2, $3)`,
      [matchId, slot1UserId || null, slot1TeamId || null]
    );
    await client.query(
      `INSERT INTO match_slots (match_id, slot_number, user_id, team_id) VALUES ($1, 2, $2, $3)`,
      [matchId, slot2UserId || null, slot2TeamId || null]
    );

    // Notify + SMS participants
    const participantIds = [slot1UserId, slot2UserId].filter(Boolean);
    for (const userId of participantIds) {
      const { rows: userRows } = await client.query('SELECT first_name, phone FROM users WHERE id = $1', [userId]);
      if (!userRows[0]) continue;
      await client.query(
        `INSERT INTO notifications (user_id, type, message, data) VALUES ($1, 'match_assigned', $2, $3)`,
        [userId,
          `Admin scheduled a ${type} match for you on ${matchDate} at ${courtRows[0].name}${timeSlot ? ' at ' + timeSlot : ''}.`,
          JSON.stringify({ matchId })]
      );
      if (sendSms && userRows[0].phone) {
        await sendSMS(userRows[0].phone,
          `🏓 NovaPickle: A match has been scheduled for you on ${matchDate} at ${courtRows[0].name}${timeSlot ? ' at ' + timeSlot : ''}. Check the app: ${process.env.APP_URL}`
        );
      }
    }

    await client.query('COMMIT');
    res.status(201).json({ message: 'Match created', matchId });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Admin create match error:', err);
    res.status(500).json({ error: 'Failed to create match' });
  } finally { client.release(); }
});

// PUT /api/v1/admin/matches/:id/score — override / set score
router.put('/matches/:id/score', async (req, res) => {
  const parsed = z.object({
    scoreSlot1: z.number().int().min(0),
    scoreSlot2: z.number().int().min(0),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { scoreSlot1, scoreSlot2 } = parsed.data;

  const { rows: matchRows } = await pool.query('SELECT id FROM matches WHERE id = $1', [req.params.id]);
  if (!matchRows[0]) return res.status(404).json({ error: 'Match not found' });

  // Upsert score — mark as confirmed immediately (admin override)
  await pool.query(`
    INSERT INTO scores (match_id, submitted_by_user_id, score_slot1, score_slot2, confirmed_by_loser, confirmed_at)
    VALUES ($1, $2, $3, $4, true, NOW())
    ON CONFLICT (match_id) DO UPDATE
      SET score_slot1 = EXCLUDED.score_slot1,
          score_slot2 = EXCLUDED.score_slot2,
          confirmed_by_loser = true,
          confirmed_at = NOW(),
          submitted_by_user_id = EXCLUDED.submitted_by_user_id
  `, [req.params.id, req.user.id, scoreSlot1, scoreSlot2]);

  // Mark match completed
  await pool.query(`UPDATE matches SET status = 'completed' WHERE id = $1`, [req.params.id]);

  res.json({ message: 'Score overridden' });
});

// DELETE /api/v1/admin/matches/all — cancel all non-completed matches
router.delete('/matches/all', async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`
      SELECT id FROM matches WHERE status NOT IN ('completed', 'expired')
    `);
    if (rows.length === 0) {
      await client.query('ROLLBACK');
      return res.json({ message: 'No active matches to cancel', count: 0 });
    }
    const ids = rows.map(r => r.id);
    await client.query(`DELETE FROM scores WHERE match_id = ANY($1)`, [ids]);
    await client.query(`DELETE FROM match_slots WHERE match_id = ANY($1)`, [ids]);
    await client.query(`DELETE FROM matches WHERE id = ANY($1)`, [ids]);
    await client.query('COMMIT');
    res.json({ message: `Cancelled ${ids.length} match${ids.length !== 1 ? 'es' : ''}`, count: ids.length });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Cancel all matches error:', err);
    res.status(500).json({ error: 'Failed to cancel matches' });
  } finally { client.release(); }
});

// DELETE /api/v1/admin/matches/:id — delete a match
router.delete('/matches/:id', async (req, res) => {
  await pool.query('DELETE FROM match_slots WHERE match_id = $1', [req.params.id]);
  await pool.query('DELETE FROM scores WHERE match_id = $1', [req.params.id]);
  const { rows } = await pool.query('DELETE FROM matches WHERE id = $1 RETURNING id', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Match not found' });
  res.json({ message: 'Match deleted' });
});

// PUT /api/v1/admin/matches/:id/status — force a status change
router.put('/matches/:id/status', async (req, res) => {
  const parsed = z.object({ status: z.enum(['pending', 'confirmed', 'up_for_grabs', 'claimed', 'expired', 'completed']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { rows } = await pool.query(
    'UPDATE matches SET status = $1 WHERE id = $2 RETURNING *',
    [parsed.data.status, req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Match not found' });
  res.json({ message: 'Status updated', match: rows[0] });
});

// ─── NPSCORE ──────────────────────────────────────────────────────────────────

// GET /api/v1/admin/np-score/status
router.get('/np-score/status', async (_req, res) => {
  const { rows } = await pool.query(`SELECT value FROM app_settings WHERE key = 'np_score_enabled'`);
  res.json({ enabled: rows[0]?.value === 'true' });
});

// PUT /api/v1/admin/np-score/toggle
router.put('/np-score/toggle', async (req, res) => {
  const { enabled } = req.body;
  if (typeof enabled !== 'boolean') return res.status(400).json({ error: 'enabled must be boolean' });
  await pool.query(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('np_score_enabled', $1, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [enabled ? 'true' : 'false']
  );
  res.json({ message: `NPScore ${enabled ? 'enabled' : 'disabled'}`, enabled });
});

// GET /api/v1/admin/np-score/leaderboard
router.get('/np-score/leaderboard', async (_req, res) => {
  const { rows } = await pool.query(`
    SELECT u.id, u.first_name || ' ' || u.last_name as name,
           u.np_score,
           COUNT(h.id) as matches_rated,
           (SELECT h2.change FROM np_score_history h2
            WHERE h2.user_id = u.id ORDER BY h2.created_at DESC LIMIT 1) as last_change
    FROM users u
    LEFT JOIN np_score_history h ON h.user_id = u.id
    WHERE u.is_banned = false
    GROUP BY u.id
    ORDER BY u.np_score DESC
    LIMIT 100
  `);
  res.json(rows);
});

// POST /api/v1/admin/run-matchmaking — trigger matchmaking on demand
router.post('/run-matchmaking', async (_req, res) => {
  try {
    await runDailyMatchmaking();
    res.json({ message: 'Matchmaking completed' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/v1/admin/run-tournament — trigger tournament bracket generation on demand
router.post('/run-tournament', async (_req, res) => {
  try {
    await generateTournamentBracket();
    res.json({ message: 'Tournament bracket generated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/v1/admin/courts — all verified courts for dropdowns
router.get('/courts', async (_req, res) => {
  const { rows } = await pool.query('SELECT id, name, address FROM courts WHERE verified = true ORDER BY name');
  res.json(rows);
});

// ─── USERS ────────────────────────────────────────────────────────────────────

router.get('/users', async (req, res) => {
  const q = req.query.q?.toString();
  let query = `
    SELECT u.id, u.first_name, u.last_name, u.email, u.phone, u.player_type, u.skill_level,
           u.is_admin, u.is_banned, u.created_at,
           COUNT(DISTINCT ms.id) as total_matches
    FROM users u
    LEFT JOIN match_slots ms ON ms.user_id = u.id
    WHERE 1=1
  `;
  const params = [];
  if (q) { query += ` AND (u.first_name ILIKE $1 OR u.last_name ILIKE $1 OR u.email ILIKE $1 OR u.phone ILIKE $1)`; params.push(`%${q}%`); }
  query += ' GROUP BY u.id ORDER BY u.created_at DESC LIMIT 100';
  const { rows } = await pool.query(query, params);
  res.json(rows);
});

router.put('/users/:id/ban', async (req, res) => {
  const { ban } = req.body;
  const { rows } = await pool.query(
    'UPDATE users SET is_banned = $1 WHERE id = $2 RETURNING id, first_name, last_name, is_banned',
    [ban !== false, req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'User not found' });
  res.json({ user: rows[0] });
});

export default router;
