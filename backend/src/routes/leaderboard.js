import { Router } from 'express';
import pool from '../db/index.js';
import { authenticate } from '../middleware/auth.js';
import { format, startOfWeek } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

const TZ = 'America/New_York';
const router = Router();

// GET /api/v1/leaderboard — weekly Mon-Thu standings
router.get('/', authenticate, async (req, res) => {
  const now = toZonedTime(new Date(), TZ);
  const monday = startOfWeek(now, { weekStartsOn: 1 });
  const thursday = new Date(monday);
  thursday.setDate(thursday.getDate() + 3);

  const weekStart = format(monday, 'yyyy-MM-dd');
  const weekEnd = format(thursday, 'yyyy-MM-dd');

  // Singles — count score wins immediately on submission (no confirmed_by_loser required)
  const { rows: singles } = await pool.query(`
    WITH user_matches AS (
      -- Active/completed slot records
      SELECT
        u.id, u.first_name || ' ' || u.last_name as name,
        ms.slot_number,
        m.id as match_id,
        ms2.forfeited as opp_forfeited, ms.forfeited as self_forfeited,
        s.id as score_id, s.score_slot1, s.score_slot2
      FROM users u
      JOIN match_slots ms ON ms.user_id = u.id
      JOIN matches m ON m.id = ms.match_id
        AND m.type = 'singles' AND m.is_tournament = false
        AND m.match_date BETWEEN $1 AND $2
      JOIN match_slots ms2 ON ms2.match_id = m.id AND ms2.slot_number != ms.slot_number
      LEFT JOIN scores s ON s.match_id = m.id
      UNION ALL
      -- Forfeit records: user left the slot, counts as a loss
      SELECT
        u.id, u.first_name || ' ' || u.last_name as name,
        ms.slot_number,
        m.id as match_id,
        false as opp_forfeited, true as self_forfeited,
        NULL::uuid as score_id, NULL::integer as score_slot1, NULL::integer as score_slot2
      FROM users u
      JOIN match_slots ms ON ms.forfeited_user_id = u.id
      JOIN matches m ON m.id = ms.match_id
        AND m.type = 'singles' AND m.is_tournament = false
        AND m.match_date BETWEEN $1 AND $2
    )
    SELECT
      id, name, 'singles' as type,
      COUNT(CASE WHEN (opp_forfeited = true AND self_forfeited = false)
                   OR (score_id IS NOT NULL AND slot_number = 1 AND score_slot1 > score_slot2)
                   OR (score_id IS NOT NULL AND slot_number = 2 AND score_slot2 > score_slot1)
               THEN 1 END) as wins,
      COUNT(CASE WHEN (self_forfeited = true AND opp_forfeited = false)
                   OR (score_id IS NOT NULL AND slot_number = 1 AND score_slot1 < score_slot2)
                   OR (score_id IS NOT NULL AND slot_number = 2 AND score_slot2 < score_slot1)
               THEN 1 END) as losses,
      COUNT(CASE WHEN score_id IS NOT NULL AND score_slot1 = score_slot2 THEN 1 END) as ties,
      COUNT(match_id) as total,
      COALESCE(SUM(CASE
        WHEN score_id IS NOT NULL AND slot_number = 1 THEN score_slot1 - score_slot2
        WHEN score_id IS NOT NULL AND slot_number = 2 THEN score_slot2 - score_slot1
        ELSE 0
      END), 0) as point_diff
    FROM user_matches
    GROUP BY id, name
  `, [weekStart, weekEnd]);

  // Doubles — same logic for teams
  const { rows: doubles } = await pool.query(`
    WITH team_matches AS (
      SELECT
        dt.id, dt.team_name as name,
        ms.slot_number,
        m.id as match_id,
        ms2.forfeited as opp_forfeited, ms.forfeited as self_forfeited,
        s.id as score_id, s.score_slot1, s.score_slot2
      FROM doubles_teams dt
      JOIN match_slots ms ON ms.team_id = dt.id
      JOIN matches m ON m.id = ms.match_id
        AND m.type = 'doubles' AND m.is_tournament = false
        AND m.match_date BETWEEN $1 AND $2
      JOIN match_slots ms2 ON ms2.match_id = m.id AND ms2.slot_number != ms.slot_number
      LEFT JOIN scores s ON s.match_id = m.id
    )
    SELECT
      id, name, 'doubles' as type,
      COUNT(CASE WHEN (opp_forfeited = true AND self_forfeited = false)
                   OR (score_id IS NOT NULL AND slot_number = 1 AND score_slot1 > score_slot2)
                   OR (score_id IS NOT NULL AND slot_number = 2 AND score_slot2 > score_slot1)
               THEN 1 END) as wins,
      COUNT(CASE WHEN (self_forfeited = true AND opp_forfeited = false)
                   OR (score_id IS NOT NULL AND slot_number = 1 AND score_slot1 < score_slot2)
                   OR (score_id IS NOT NULL AND slot_number = 2 AND score_slot2 < score_slot1)
               THEN 1 END) as losses,
      COUNT(CASE WHEN score_id IS NOT NULL AND score_slot1 = score_slot2 THEN 1 END) as ties,
      COUNT(match_id) as total,
      COALESCE(SUM(CASE
        WHEN score_id IS NOT NULL AND slot_number = 1 THEN score_slot1 - score_slot2
        WHEN score_id IS NOT NULL AND slot_number = 2 THEN score_slot2 - score_slot1
        ELSE 0
      END), 0) as point_diff
    FROM team_matches
    GROUP BY id, name
  `, [weekStart, weekEnd]);

  const combined = [...singles, ...doubles]
    .map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      wins: parseInt(r.wins),
      losses: parseInt(r.losses),
      ties: parseInt(r.ties),
      total: parseInt(r.total),
      pointDiff: parseInt(r.point_diff),
      winPct: parseInt(r.total) > 0
        ? (parseInt(r.wins) / parseInt(r.total) * 100).toFixed(1)
        : '0.0',
    }))
    // Tiebreakers: wins → point differential → games played → fewest ties
    .sort((a, b) =>
      b.wins - a.wins ||
      b.pointDiff - a.pointDiff ||
      b.total - a.total ||
      a.ties - b.ties
    );

  res.json({ leaderboard: combined, weekStart, weekEnd });
});

// GET /api/v1/leaderboard/my-stats
router.get('/my-stats', authenticate, async (req, res) => {
  const now = toZonedTime(new Date(), TZ);
  const monday = startOfWeek(now, { weekStartsOn: 1 });
  const thursday = new Date(monday);
  thursday.setDate(thursday.getDate() + 3);

  const weekStart = format(monday, 'yyyy-MM-dd');
  const weekEnd = format(thursday, 'yyyy-MM-dd');

  // Count score-based results + forfeits (forfeit = loss)
  const { rows } = await pool.query(`
    SELECT
      SUM(wins) as wins, SUM(losses) as losses, SUM(ties) as ties
    FROM (
      SELECT
        COUNT(CASE WHEN s.id IS NOT NULL AND (
                (ms.slot_number = 1 AND s.score_slot1 > s.score_slot2) OR
                (ms.slot_number = 2 AND s.score_slot2 > s.score_slot1)
              ) THEN 1 END) as wins,
        COUNT(CASE WHEN s.id IS NOT NULL AND (
                (ms.slot_number = 1 AND s.score_slot1 < s.score_slot2) OR
                (ms.slot_number = 2 AND s.score_slot2 < s.score_slot1)
              ) THEN 1 END) as losses,
        COUNT(CASE WHEN s.id IS NOT NULL AND s.score_slot1 = s.score_slot2 THEN 1 END) as ties
      FROM match_slots ms
      JOIN matches m ON m.id = ms.match_id AND m.is_tournament = false
        AND m.match_date BETWEEN $1 AND $2
      LEFT JOIN scores s ON s.match_id = m.id
      WHERE ms.user_id = $3
      UNION ALL
      SELECT 0 as wins, COUNT(*) as losses, 0 as ties
      FROM match_slots ms
      JOIN matches m ON m.id = ms.match_id AND m.is_tournament = false
        AND m.match_date BETWEEN $1 AND $2
      WHERE ms.forfeited_user_id = $3
    ) t
  `, [weekStart, weekEnd, req.user.id]);

  res.json({
    wins: parseInt(rows[0]?.wins || 0),
    losses: parseInt(rows[0]?.losses || 0),
    ties: parseInt(rows[0]?.ties || 0),
    weekStart,
    weekEnd,
  });
});

export default router;
