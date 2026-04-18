import { Router } from 'express';
import { z } from 'zod';
import pool from '../db/index.js';
import { authenticate } from '../middleware/auth.js';
import { sendSMS } from '../services/twilio.js';
import { updateNpScores, applyForfeitLoss } from '../services/npScore.js';
import { format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

const TZ = 'America/New_York';
const router = Router();

async function getMatchDetail(matchId, userId) {
  const { rows: matches } = await pool.query(`
    SELECT m.*, c.name as court_name, c.lat, c.lng, c.address as court_address,
           ms1.id as slot1_id, ms1.user_id as s1_user_id, ms1.team_id as s1_team_id,
           ms1.confirmed as s1_confirmed, ms1.forfeited as s1_forfeited, ms1.claimed_at as s1_claimed_at,
           ms2.id as slot2_id, ms2.user_id as s2_user_id, ms2.team_id as s2_team_id,
           ms2.confirmed as s2_confirmed, ms2.forfeited as s2_forfeited, ms2.claimed_at as s2_claimed_at,
           u1.first_name || ' ' || u1.last_name as s1_user_name, u1.phone as s1_phone,
           u2.first_name || ' ' || u2.last_name as s2_user_name, u2.phone as s2_phone,
           dt1.team_name as s1_team_name, dt2.team_name as s2_team_name,
           s.id as score_id, s.score_slot1, s.score_slot2, s.confirmed_by_loser, s.disputed,
           s.submitted_by_user_id as score_submitted_by
    FROM matches m
    JOIN courts c ON c.id = m.court_id
    JOIN match_slots ms1 ON ms1.match_id = m.id AND ms1.slot_number = 1
    JOIN match_slots ms2 ON ms2.match_id = m.id AND ms2.slot_number = 2
    LEFT JOIN users u1 ON u1.id = ms1.user_id
    LEFT JOIN users u2 ON u2.id = ms2.user_id
    LEFT JOIN doubles_teams dt1 ON dt1.id = ms1.team_id
    LEFT JOIN doubles_teams dt2 ON dt2.id = ms2.team_id
    LEFT JOIN scores s ON s.match_id = m.id
    WHERE m.id = $1
  `, [matchId]);

  if (!matches[0]) return null;

  const m = matches[0];

  // Determine if current user is in this match
  const userSlot = await getUserSlot(userId, matchId);

  return {
    id: m.id,
    type: m.type,
    matchDate: m.match_date,
    timeSlot: m.time_slot,
    status: m.status,
    isTournament: m.is_tournament,
    tournamentRound: m.tournament_round,
    court: { name: m.court_name, lat: m.lat, lng: m.lng, address: m.court_address },
    slot1: {
      id: m.slot1_id,
      userId: m.s1_user_id,
      teamId: m.s1_team_id,
      name: m.s1_team_name || m.s1_user_name,
      confirmed: m.s1_confirmed,
      forfeited: m.s1_forfeited,
      claimedAt: m.s1_claimed_at,
    },
    slot2: {
      id: m.slot2_id,
      userId: m.s2_user_id,
      teamId: m.s2_team_id,
      name: m.s2_team_name || m.s2_user_name,
      confirmed: m.s2_confirmed,
      forfeited: m.s2_forfeited,
      claimedAt: m.s2_claimed_at,
    },
    score: m.score_id ? {
      id: m.score_id,
      scoreSlot1: m.score_slot1,
      scoreSlot2: m.score_slot2,
      confirmedByLoser: m.confirmed_by_loser,
      disputed: m.disputed,
      submittedBy: m.score_submitted_by,
    } : null,
    userSlot,
  };
}

async function getUserSlot(userId, matchId) {
  if (!userId) return null;
  const { rows } = await pool.query(`
    SELECT ms.slot_number FROM match_slots ms
    LEFT JOIN doubles_teams dt ON dt.id = ms.team_id
    WHERE ms.match_id = $1
      AND (ms.user_id = $2 OR dt.player1_id = $2 OR dt.player2_id = $2)
    LIMIT 1
  `, [matchId, userId]);
  return rows[0]?.slot_number || null;
}

// GET /api/v1/matches — user's matches
router.get('/', authenticate, async (req, res) => {
  const { rows } = await pool.query(`
    SELECT DISTINCT m.id, m.type, m.match_date, m.time_slot, m.status, m.is_tournament,
           c.name as court_name,
           ms1.user_id as s1_user_id, ms1.team_id as s1_team_id,
           ms2.user_id as s2_user_id, ms2.team_id as s2_team_id,
           u1.first_name || ' ' || u1.last_name as s1_name,
           u2.first_name || ' ' || u2.last_name as s2_name,
           dt1.team_name as s1_team_name, dt2.team_name as s2_team_name
    FROM matches m
    JOIN courts c ON c.id = m.court_id
    JOIN match_slots ms1 ON ms1.match_id = m.id AND ms1.slot_number = 1
    JOIN match_slots ms2 ON ms2.match_id = m.id AND ms2.slot_number = 2
    LEFT JOIN users u1 ON u1.id = ms1.user_id
    LEFT JOIN users u2 ON u2.id = ms2.user_id
    LEFT JOIN doubles_teams dt1 ON dt1.id = ms1.team_id
    LEFT JOIN doubles_teams dt2 ON dt2.id = ms2.team_id
    LEFT JOIN doubles_teams udt ON (udt.player1_id = $1 OR udt.player2_id = $1) AND udt.active = true
    WHERE ms1.user_id = $1 OR ms2.user_id = $1
       OR ms1.team_id = udt.id OR ms2.team_id = udt.id
    ORDER BY m.match_date DESC, m.time_slot DESC
    LIMIT 50
  `, [req.user.id]);

  res.json(rows.map((m) => ({
    id: m.id,
    type: m.type,
    matchDate: m.match_date,
    timeSlot: m.time_slot,
    status: m.status,
    isTournament: m.is_tournament,
    courtName: m.court_name,
    slot1Name: m.s1_team_name || m.s1_name || 'Open',
    slot2Name: m.s2_team_name || m.s2_name || 'Open',
  })));
});

// GET /api/v1/matches/today — today's match for user
router.get('/today', authenticate, async (req, res) => {
  const now = toZonedTime(new Date(), TZ);
  const todayStr = format(now, 'yyyy-MM-dd');

  const { rows } = await pool.query(`
    SELECT DISTINCT m.id FROM matches m
    JOIN match_slots ms ON ms.match_id = m.id
    LEFT JOIN doubles_teams dt ON dt.id = ms.team_id
    WHERE m.match_date = $1 AND m.is_tournament = false
      AND (ms.user_id = $2 OR dt.player1_id = $2 OR dt.player2_id = $2)
    LIMIT 1
  `, [todayStr, req.user.id]);

  if (!rows[0]) return res.json(null);
  const match = await getMatchDetail(rows[0].id, req.user.id);
  res.json(match);
});

// GET /api/v1/matches/up-for-grabs — available up_for_grabs matches
router.get('/up-for-grabs', authenticate, async (req, res) => {
  const now = toZonedTime(new Date(), TZ);
  const todayStr = format(now, 'yyyy-MM-dd');

  const { rows } = await pool.query(`
    SELECT m.id, m.type, c.name as court_name,
           ms1.user_id as s1_user_id, ms1.team_id as s1_team_id,
           ms2.user_id as s2_user_id, ms2.team_id as s2_team_id
    FROM matches m
    JOIN courts c ON c.id = m.court_id
    JOIN match_slots ms1 ON ms1.match_id = m.id AND ms1.slot_number = 1
    JOIN match_slots ms2 ON ms2.match_id = m.id AND ms2.slot_number = 2
    WHERE m.match_date = $1 AND m.status = 'up_for_grabs'
    ORDER BY m.created_at
  `, [todayStr]);
  res.json(rows);
});

// GET /api/v1/matches/schedule — full public schedule (all matches, next 14 days)
router.get('/schedule', authenticate, async (req, res) => {
  const now = toZonedTime(new Date(), TZ);
  const todayStr = format(now, 'yyyy-MM-dd');
  const rangeEnd = format(new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000), 'yyyy-MM-dd');

  // Also grab the user's active doubles team so we can mark their team matches
  const { rows: teamRows } = await pool.query(
    `SELECT id FROM doubles_teams WHERE (player1_id = $1 OR player2_id = $1) AND active = true LIMIT 1`,
    [req.user.id]
  );
  const userTeamId = teamRows[0]?.id || null;

  const { rows } = await pool.query(`
    SELECT m.id, m.type, m.match_date, m.time_slot, m.status, m.is_tournament,
           c.name as court_name, c.address as court_address,
           ms1.user_id as s1_user_id, ms1.team_id as s1_team_id,
           ms1.confirmed as s1_confirmed, ms1.forfeited as s1_forfeited,
           ms2.user_id as s2_user_id, ms2.team_id as s2_team_id,
           ms2.confirmed as s2_confirmed, ms2.forfeited as s2_forfeited,
           u1.first_name || ' ' || u1.last_name as s1_name,
           u2.first_name || ' ' || u2.last_name as s2_name,
           dt1.team_name as s1_team_name, dt2.team_name as s2_team_name,
           s.score_slot1, s.score_slot2, s.confirmed_by_loser
    FROM matches m
    JOIN courts c ON c.id = m.court_id
    JOIN match_slots ms1 ON ms1.match_id = m.id AND ms1.slot_number = 1
    JOIN match_slots ms2 ON ms2.match_id = m.id AND ms2.slot_number = 2
    LEFT JOIN users u1 ON u1.id = ms1.user_id
    LEFT JOIN users u2 ON u2.id = ms2.user_id
    LEFT JOIN doubles_teams dt1 ON dt1.id = ms1.team_id
    LEFT JOIN doubles_teams dt2 ON dt2.id = ms2.team_id
    LEFT JOIN scores s ON s.match_id = m.id
    WHERE m.match_date >= $1 AND m.match_date <= $2
    ORDER BY m.match_date ASC, m.time_slot ASC NULLS LAST, m.created_at ASC
  `, [todayStr, rangeEnd]);

  const userId = req.user.id;
  res.json(rows.map((m) => {
    const isMyMatch =
      m.s1_user_id === userId || m.s2_user_id === userId ||
      (userTeamId && (m.s1_team_id === userTeamId || m.s2_team_id === userTeamId));
    return {
      id: m.id,
      type: m.type,
      matchDate: m.match_date,
      timeSlot: m.time_slot,
      status: m.status,
      isTournament: m.is_tournament,
      courtName: m.court_name,
      courtAddress: m.court_address,
      isMyMatch,
      slot1: {
        userId: m.s1_user_id,
        teamId: m.s1_team_id,
        name: m.s1_team_name || m.s1_name || null,
        confirmed: m.s1_confirmed,
        forfeited: m.s1_forfeited,
      },
      slot2: {
        userId: m.s2_user_id,
        teamId: m.s2_team_id,
        name: m.s2_team_name || m.s2_name || null,
        confirmed: m.s2_confirmed,
        forfeited: m.s2_forfeited,
      },
      score: (m.score_slot1 != null) ? {
        slot1: m.score_slot1,
        slot2: m.score_slot2,
        confirmed: m.confirmed_by_loser,
      } : null,
    };
  }));
});

// GET /api/v1/matches/:id
router.get('/:id', authenticate, async (req, res) => {
  const match = await getMatchDetail(req.params.id, req.user.id);
  if (!match) return res.status(404).json({ error: 'Match not found' });
  res.json(match);
});

// POST /api/v1/matches/:id/confirm
router.post('/:id/confirm', authenticate, async (req, res) => {
  const userSlot = await getUserSlot(req.user.id, req.params.id);
  if (!userSlot) return res.status(403).json({ error: 'You are not in this match' });

  const { rows } = await pool.query(
    `UPDATE match_slots SET confirmed = true, confirmed_at = NOW()
     WHERE match_id = $1 AND slot_number = $2 RETURNING *`,
    [req.params.id, userSlot]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Match not found' });

  // Check if both confirmed
  const { rows: bothSlots } = await pool.query(
    'SELECT confirmed FROM match_slots WHERE match_id = $1',
    [req.params.id]
  );
  if (bothSlots.every((s) => s.confirmed)) {
    await pool.query(`UPDATE matches SET status = 'confirmed' WHERE id = $1`, [req.params.id]);
  }

  res.json({ message: 'Match confirmed' });
});

// POST /api/v1/matches/:id/forfeit
router.post('/:id/forfeit', authenticate, async (req, res) => {
  const userSlot = await getUserSlot(req.user.id, req.params.id);
  if (!userSlot) return res.status(403).json({ error: 'You are not in this match' });

  const { rows: matchRows } = await pool.query('SELECT * FROM matches WHERE id = $1', [req.params.id]);
  if (!matchRows[0]) return res.status(404).json({ error: 'Match not found' });
  if (!['pending', 'confirmed'].includes(matchRows[0].status)) {
    return res.status(400).json({ error: 'Cannot forfeit this match' });
  }

  // Check if the other player is already present (not forfeited/empty)
  const { rows: otherSlot } = await pool.query(
    `SELECT user_id, team_id FROM match_slots WHERE match_id = $1 AND slot_number != $2`,
    [req.params.id, userSlot]
  );
  const otherHasPlayer = !!(otherSlot[0]?.user_id || otherSlot[0]?.team_id);

  if (otherHasPlayer) {
    // Record who forfeited (for leaderboard loss), then wipe the slot clean so it's claimable
    await pool.query(
      `UPDATE match_slots
       SET forfeited_user_id = user_id,
           user_id = NULL, team_id = NULL,
           confirmed = false, forfeited = false,
           confirmed_at = NULL, claimed_at = NULL
       WHERE match_id = $1 AND slot_number = $2`,
      [req.params.id, userSlot]
    );
    await pool.query(`UPDATE matches SET status = 'up_for_grabs' WHERE id = $1`, [req.params.id]);
    // NPScore: apply forfeit loss (no-op if feature disabled)
    applyForfeitLoss(req.user.id, req.params.id, otherSlot[0].user_id).catch(() => {});
  } else {
    // Both slots are now empty — expire the match
    await pool.query(
      `UPDATE match_slots SET forfeited = true WHERE match_id = $1 AND slot_number = $2`,
      [req.params.id, userSlot]
    );
    await pool.query(`UPDATE matches SET status = 'expired' WHERE id = $1`, [req.params.id]);
  }

  res.json({ message: 'Forfeited match' });
});

// POST /api/v1/matches/:id/claim/:slot — claim up_for_grabs slot
router.post('/:id/claim/:slot', authenticate, async (req, res) => {
  const slotNum = parseInt(req.params.slot);
  if (![1, 2].includes(slotNum)) return res.status(400).json({ error: 'Invalid slot number' });

  const { rows: matchRows } = await pool.query('SELECT * FROM matches WHERE id = $1', [req.params.id]);
  if (!matchRows[0]) return res.status(404).json({ error: 'Match not found' });
  if (matchRows[0].status !== 'up_for_grabs') return res.status(400).json({ error: 'Match is not up for grabs' });

  const { rows: slotRows } = await pool.query(
    'SELECT * FROM match_slots WHERE match_id = $1 AND slot_number = $2',
    [req.params.id, slotNum]
  );
  if (!slotRows[0]) return res.status(404).json({ error: 'Slot not found' });
  if (slotRows[0].user_id || slotRows[0].team_id) return res.status(400).json({ error: 'Slot already claimed' });
  if (slotRows[0].forfeited_user_id === req.user.id) {
    return res.status(400).json({ error: 'You cannot reclaim a match you forfeited' });
  }

  // Enforce per-type daily claim limits: 2 singles, 1 doubles
  const now = toZonedTime(new Date(), TZ);
  const todayStr = format(now, 'yyyy-MM-dd');
  const matchType = matchRows[0].type;

  if (matchType === 'singles') {
    const { rows: singlesCount } = await pool.query(`
      SELECT COUNT(*) FROM match_slots ms
      JOIN matches m ON m.id = ms.match_id
      WHERE m.match_date = $1 AND m.id != $2 AND m.type = 'singles'
        AND ms.user_id = $3
    `, [todayStr, req.params.id, req.user.id]);
    if (parseInt(singlesCount[0].count) >= 2) {
      return res.status(400).json({ error: 'You already have 2 singles matches today' });
    }
  } else {
    const { rows: doublesCount } = await pool.query(`
      SELECT COUNT(*) FROM match_slots ms
      JOIN matches m ON m.id = ms.match_id
      LEFT JOIN doubles_teams dt ON dt.id = ms.team_id
      WHERE m.match_date = $1 AND m.id != $2 AND m.type = 'doubles'
        AND (ms.user_id = $3 OR dt.player1_id = $3 OR dt.player2_id = $3)
    `, [todayStr, req.params.id, req.user.id]);
    if (parseInt(doublesCount[0].count) >= 1) {
      return res.status(400).json({ error: 'You already have a doubles match today' });
    }
  }

  // For doubles match, check if user is part of a team
  let teamId = null;
  if (matchRows[0].type === 'doubles') {
    const { rows: team } = await pool.query(
      'SELECT id FROM doubles_teams WHERE (player1_id = $1 OR player2_id = $1) AND active = true LIMIT 1',
      [req.user.id]
    );
    if (team[0]) teamId = team[0].id;
  }

  await pool.query(
    `UPDATE match_slots SET user_id = $1, team_id = $2, claimed_at = NOW() WHERE match_id = $3 AND slot_number = $4`,
    [teamId ? null : req.user.id, teamId, req.params.id, slotNum]
  );

  // Check if both slots filled — if so, reset confirmations and return to pending
  const { rows: allSlots } = await pool.query(
    'SELECT * FROM match_slots WHERE match_id = $1',
    [req.params.id]
  );
  const bothFilled = allSlots.every((s) => s.user_id || s.team_id);
  if (bothFilled) {
    await pool.query(
      `UPDATE match_slots SET confirmed = false, confirmed_at = NULL WHERE match_id = $1`,
      [req.params.id]
    );
    await pool.query(`UPDATE matches SET status = 'pending' WHERE id = $1`, [req.params.id]);
  }

  res.json({ message: 'Slot claimed successfully' });
});

// POST /api/v1/matches/:id/score — submit score
router.post('/:id/score', authenticate, async (req, res) => {
  const schema = z.object({ scoreSlot1: z.number().int().min(0), scoreSlot2: z.number().int().min(0) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const userSlot = await getUserSlot(req.user.id, req.params.id);
  if (!userSlot) return res.status(403).json({ error: 'You are not in this match' });

  const { rows: existing } = await pool.query('SELECT id FROM scores WHERE match_id = $1', [req.params.id]);
  if (existing.length > 0) return res.status(400).json({ error: 'Score already submitted' });

  const { scoreSlot1, scoreSlot2 } = parsed.data;
  await pool.query(
    `INSERT INTO scores (match_id, submitted_by_user_id, score_slot1, score_slot2)
     VALUES ($1, $2, $3, $4)`,
    [req.params.id, req.user.id, scoreSlot1, scoreSlot2]
  );

  // Notify the opponent
  const opponentSlot = userSlot === 1 ? 2 : 1;
  const { rows: opponentRows } = await pool.query(`
    SELECT u.phone, u.id as user_id FROM match_slots ms
    LEFT JOIN users u ON u.id = ms.user_id
    LEFT JOIN doubles_teams dt ON dt.id = ms.team_id
    LEFT JOIN users u2 ON u2.id = dt.player1_id
    WHERE ms.match_id = $1 AND ms.slot_number = $2
    LIMIT 1
  `, [req.params.id, opponentSlot]);

  if (opponentRows[0]?.phone) {
    await sendSMS(
      opponentRows[0].phone,
      `🏓 NovaPickle: ${scoreSlot1}-${scoreSlot2} score submitted by your opponent. Confirm or dispute in the app: ${process.env.APP_URL}`
    );
  }
  if (opponentRows[0]?.user_id) {
    await pool.query(
      `INSERT INTO notifications (user_id, type, message, data) VALUES ($1, 'score_submitted', $2, $3)`,
      [opponentRows[0].user_id,
        `Score ${scoreSlot1}-${scoreSlot2} submitted. Please confirm or dispute.`,
        JSON.stringify({ matchId: req.params.id })]
    );
  }

  res.json({ message: 'Score submitted' });
});

// POST /api/v1/matches/:id/confirm-score
router.post('/:id/confirm-score', authenticate, async (req, res) => {
  const userSlot = await getUserSlot(req.user.id, req.params.id);
  if (!userSlot) return res.status(403).json({ error: 'You are not in this match' });

  const { rows: scoreRows } = await pool.query('SELECT * FROM scores WHERE match_id = $1', [req.params.id]);
  if (!scoreRows[0]) return res.status(404).json({ error: 'No score submitted yet' });
  if (scoreRows[0].submitted_by_user_id === req.user.id) {
    return res.status(400).json({ error: 'You submitted this score; your opponent must confirm' });
  }

  await pool.query(
    `UPDATE scores SET confirmed_by_loser = true, confirmed_at = NOW() WHERE match_id = $1`,
    [req.params.id]
  );
  await pool.query(`UPDATE matches SET status = 'completed' WHERE id = $1`, [req.params.id]);

  // NPScore: update ratings based on confirmed result (no-op if feature disabled)
  updateNpScores(req.params.id, scoreRows[0].score_slot1, scoreRows[0].score_slot2).catch(() => {});

  res.json({ message: 'Score confirmed' });
});

// POST /api/v1/matches/:id/dispute-score
router.post('/:id/dispute-score', authenticate, async (req, res) => {
  const userSlot = await getUserSlot(req.user.id, req.params.id);
  if (!userSlot) return res.status(403).json({ error: 'You are not in this match' });

  await pool.query(`UPDATE scores SET disputed = true WHERE match_id = $1`, [req.params.id]);

  // Notify admin
  await pool.query(
    `INSERT INTO notifications (user_id, type, message, data)
     SELECT id, 'score_disputed', $1, $2 FROM users WHERE is_admin = true`,
    [`Score disputed for match ${req.params.id}`, JSON.stringify({ matchId: req.params.id })]
  );

  res.json({ message: 'Score disputed. Admin will review.' });
});

export default router;
