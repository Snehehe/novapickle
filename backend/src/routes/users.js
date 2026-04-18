import { Router } from 'express';
import { z } from 'zod';
import pool from '../db/index.js';
import { authenticate } from '../middleware/auth.js';
import { sendSMS } from '../services/twilio.js';

const router = Router();

// GET /api/v1/users/search — search users by name or email
router.get('/search', authenticate, async (req, res) => {
  const q = req.query.q?.toString().trim().slice(0, 100);
  if (!q || q.length < 2) return res.json([]);

  const { rows } = await pool.query(`
    SELECT id, first_name, last_name, email, player_type, skill_level
    FROM users
    WHERE is_banned = false AND id != $1
      AND (
        first_name ILIKE $2 OR last_name ILIKE $2 OR
        (first_name || ' ' || last_name) ILIKE $2 OR email ILIKE $3
      )
    LIMIT 20
  `, [req.user.id, `%${q}%`, `%${q}%`]);

  res.json(rows.map((u) => ({
    id: u.id,
    firstName: u.first_name,
    lastName: u.last_name,
    email: u.email,
    playerType: u.player_type,
    skillLevel: u.skill_level,
  })));
});

// GET /api/v1/users/me — moved to auth, but also here for convenience
router.get('/me', authenticate, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, first_name, last_name, email, phone, player_type, skill_level, any_court, any_doubles, age, gender, is_admin FROM users WHERE id = $1',
    [req.user.id]
  );
  const u = rows[0];

  const { rows: courts } = await pool.query(
    'SELECT c.* FROM courts c JOIN user_courts uc ON uc.court_id = c.id WHERE uc.user_id = $1',
    [req.user.id]
  );

  const { rows: team } = await pool.query(`
    SELECT dt.id, dt.team_name, dt.player1_id, dt.player2_id,
           u1.first_name || ' ' || u1.last_name as p1_name,
           u2.first_name || ' ' || u2.last_name as p2_name
    FROM doubles_teams dt
    JOIN users u1 ON u1.id = dt.player1_id JOIN users u2 ON u2.id = dt.player2_id
    WHERE (dt.player1_id = $1 OR dt.player2_id = $1) AND dt.active = true
    LIMIT 1
  `, [req.user.id]);

  const { rows: pendingRequests } = await pool.query(`
    SELECT pr.*, u.first_name || ' ' || u.last_name as from_name, u.email as from_email
    FROM partner_requests pr
    JOIN users u ON u.id = pr.from_user_id
    WHERE pr.to_user_id = $1 AND pr.status = 'pending'
  `, [req.user.id]);

  res.json({
    id: u.id,
    firstName: u.first_name,
    lastName: u.last_name,
    email: u.email,
    phone: u.phone,
    playerType: u.player_type,
    skillLevel: u.skill_level,
    anyCourtSelected: u.any_court,
    anyDoubles: u.any_doubles,
    age: u.age,
    gender: u.gender,
    isAdmin: u.is_admin,
    courts,
    doublesTeam: team[0] || null,
    pendingPartnerRequests: pendingRequests,
  });
});

// PUT /api/v1/users/me — update profile
router.put('/me', authenticate, async (req, res) => {
  const schema = z.object({
    firstName: z.string().min(1).max(100).optional(),
    lastName: z.string().min(1).max(100).optional(),
    playerType: z.enum(['singles', 'doubles', 'both']).optional(),
    skillLevel: z.enum(['beginner', 'intermediate', 'advanced', 'pro']).optional(),
    anyDoubles: z.boolean().optional(),
    age: z.number().int().min(13).max(100).nullable().optional(),
    gender: z.enum(['male', 'female', 'non-binary', 'prefer-not-to-say']).nullable().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const updates = parsed.data;
  const fields = [];
  const values = [];
  let idx = 1;

  if (updates.firstName !== undefined) { fields.push(`first_name = $${idx++}`); values.push(updates.firstName); }
  if (updates.lastName !== undefined) { fields.push(`last_name = $${idx++}`); values.push(updates.lastName); }
  if (updates.playerType !== undefined) { fields.push(`player_type = $${idx++}`); values.push(updates.playerType); }
  if (updates.skillLevel !== undefined) { fields.push(`skill_level = $${idx++}`); values.push(updates.skillLevel); }
  if (updates.anyDoubles !== undefined) { fields.push(`any_doubles = $${idx++}`); values.push(updates.anyDoubles); }
  if (updates.age !== undefined) { fields.push(`age = $${idx++}`); values.push(updates.age); }
  if (updates.gender !== undefined) { fields.push(`gender = $${idx++}`); values.push(updates.gender); }

  if (!fields.length) return res.json({ message: 'No changes' });

  values.push(req.user.id);
  const { rows } = await pool.query(
    `UPDATE users SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
    values
  );
  res.json({
    id: rows[0].id,
    firstName: rows[0].first_name,
    lastName: rows[0].last_name,
    playerType: rows[0].player_type,
    skillLevel: rows[0].skill_level,
    anyDoubles: rows[0].any_doubles,
    age: rows[0].age,
    gender: rows[0].gender,
  });
});

// POST /api/v1/users/partner-request — send partner request
router.post('/partner-request', authenticate, async (req, res) => {
  const parsed = z.object({ toUserId: z.string().uuid() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { toUserId } = parsed.data;
  if (toUserId === req.user.id) return res.status(400).json({ error: 'Cannot send request to yourself' });

  // Check user isn't already on a team
  const { rows: teamCheck } = await pool.query(
    'SELECT id FROM doubles_teams WHERE (player1_id = $1 OR player2_id = $1) AND active = true',
    [req.user.id]
  );
  if (teamCheck.length > 0) return res.status(400).json({ error: 'You are already on a doubles team. Dissolve it first.' });

  // Check target user exists and isn't on a team
  const { rows: targetRows } = await pool.query('SELECT * FROM users WHERE id = $1 AND is_banned = false', [toUserId]);
  if (!targetRows[0]) return res.status(404).json({ error: 'User not found' });

  const { rows: targetTeam } = await pool.query(
    'SELECT id FROM doubles_teams WHERE (player1_id = $1 OR player2_id = $1) AND active = true',
    [toUserId]
  );
  if (targetTeam.length > 0) return res.status(400).json({ error: 'That player is already on a team.' });

  // Check for existing pending request
  const { rows: existing } = await pool.query(
    `SELECT id FROM partner_requests WHERE from_user_id = $1 AND to_user_id = $2 AND status = 'pending'`,
    [req.user.id, toUserId]
  );
  if (existing.length > 0) return res.status(400).json({ error: 'Request already sent' });

  const { rows } = await pool.query(
    `INSERT INTO partner_requests (from_user_id, to_user_id) VALUES ($1, $2) RETURNING *`,
    [req.user.id, toUserId]
  );

  // Notify target
  await pool.query(
    `INSERT INTO notifications (user_id, type, message, data) VALUES ($1, 'partner_request', $2, $3)`,
    [toUserId,
      `${req.user.first_name} ${req.user.last_name} sent you a doubles partner request.`,
      JSON.stringify({ requestId: rows[0].id, fromUserId: req.user.id })]
  );

  const target = targetRows[0];
  if (target.phone) {
    await sendSMS(
      target.phone,
      `🏓 NovaPickle: ${req.user.first_name} ${req.user.last_name} wants to be your doubles partner! Accept in the app: ${process.env.APP_URL}`
    );
  }

  res.status(201).json({ request: rows[0] });
});

// PUT /api/v1/users/partner-request/:id — accept or decline
router.put('/partner-request/:id', authenticate, async (req, res) => {
  const parsed = z.object({ action: z.enum(['accept', 'decline']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { action } = parsed.data;
  const { rows } = await pool.query(
    `SELECT * FROM partner_requests WHERE id = $1 AND to_user_id = $2 AND status = 'pending'`,
    [req.params.id, req.user.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Request not found' });

  if (action === 'decline') {
    await pool.query(`UPDATE partner_requests SET status = 'declined' WHERE id = $1`, [req.params.id]);
    return res.json({ message: 'Request declined' });
  }

  // Accept — create doubles team
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(`UPDATE partner_requests SET status = 'accepted' WHERE id = $1`, [req.params.id]);

    const fromUser = await client.query('SELECT first_name, last_name FROM users WHERE id = $1', [rows[0].from_user_id]);
    const teamName = `${fromUser.rows[0].first_name} & ${req.user.first_name}`;

    const { rows: teamRows } = await client.query(
      `INSERT INTO doubles_teams (team_name, player1_id, player2_id, active)
       VALUES ($1, $2, $3, true) RETURNING *`,
      [teamName, rows[0].from_user_id, req.user.id]
    );

    // Notify the requester
    await client.query(
      `INSERT INTO notifications (user_id, type, message, data) VALUES ($1, 'partner_accepted', $2, $3)`,
      [rows[0].from_user_id,
        `${req.user.first_name} ${req.user.last_name} accepted your partner request! Team: ${teamName}`,
        JSON.stringify({ teamId: teamRows[0].id })]
    );

    await client.query('COMMIT');
    res.json({ message: 'Partner request accepted', team: teamRows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Failed to create team' });
  } finally {
    client.release();
  }
});

// DELETE /api/v1/users/partner — dissolve doubles team
router.delete('/partner', authenticate, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT * FROM doubles_teams WHERE (player1_id = $1 OR player2_id = $1) AND active = true',
    [req.user.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'No active doubles team found' });

  await pool.query(`UPDATE doubles_teams SET active = false WHERE id = $1`, [rows[0].id]);

  // Notify partner
  const partnerId = rows[0].player1_id === req.user.id ? rows[0].player2_id : rows[0].player1_id;
  await pool.query(
    `INSERT INTO notifications (user_id, type, message) VALUES ($1, 'team_dissolved', $2)`,
    [partnerId, `Your doubles team "${rows[0].team_name}" has been dissolved by your partner.`]
  );

  res.json({ message: 'Doubles team dissolved' });
});

// PUT /api/v1/users/team-name — update team name
router.put('/team-name', authenticate, async (req, res) => {
  const parsed = z.object({ teamName: z.string().min(1).max(100) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { rows } = await pool.query(
    `UPDATE doubles_teams SET team_name = $1 WHERE (player1_id = $2 OR player2_id = $2) AND active = true RETURNING *`,
    [parsed.data.teamName, req.user.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'No active doubles team' });
  res.json({ team: rows[0] });
});

export default router;
