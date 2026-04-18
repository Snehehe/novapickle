/**
 * NPScore — Elo-based rating system for NovaPickle.
 *
 * Currently INACTIVE. Enabled via admin toggle: app_settings.np_score_enabled = 'true'.
 *
 * Formula (standard Elo):
 *   K  = 32  (sensitivity; higher = faster adjustment)
 *   Ea = 1 / (1 + 10 ^ ((Rb - Ra) / 400))   expected score for player A
 *   Ra' = Ra + K * (Sa - Ea)
 *
 * Sa: 1 = win, 0 = loss, 0.5 = tie
 *
 * When enabled:
 *   - Called after a score is confirmed (confirm-score endpoint)
 *   - Forfeits count as a loss (Sa = 0) — handled at forfeit time
 *   - Matchmaking uses np_score to pair players of similar rating
 *   - Tournament split into tiers based on np_score when player count warrants it
 */

import pool from '../db/index.js';

const K = 32;
const DEFAULT_SCORE = 1000;

export async function isNpScoreEnabled() {
  const { rows } = await pool.query(
    `SELECT value FROM app_settings WHERE key = 'np_score_enabled'`
  );
  return rows[0]?.value === 'true';
}

/**
 * Calculate expected score for player A vs player B.
 */
function expectedScore(ratingA, ratingB) {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

/**
 * Update NPScores for both players after a match result.
 * @param {string} matchId
 * @param {number} scoreSlot1  - points scored by slot 1
 * @param {number} scoreSlot2  - points scored by slot 2
 */
export async function updateNpScores(matchId, scoreSlot1, scoreSlot2) {
  const enabled = await isNpScoreEnabled();
  if (!enabled) return;

  // Get both players from the match
  const { rows: slots } = await pool.query(`
    SELECT ms.slot_number, ms.user_id,
           u.np_score
    FROM match_slots ms
    JOIN users u ON u.id = ms.user_id
    WHERE ms.match_id = $1
    ORDER BY ms.slot_number
  `, [matchId]);

  if (slots.length !== 2 || !slots[0].user_id || !slots[1].user_id) return;

  const p1 = slots[0]; // slot 1
  const p2 = slots[1]; // slot 2

  const r1 = parseFloat(p1.np_score) || DEFAULT_SCORE;
  const r2 = parseFloat(p2.np_score) || DEFAULT_SCORE;

  // Actual scores: 1=win, 0=loss, 0.5=tie
  let s1, s2;
  if (scoreSlot1 > scoreSlot2)      { s1 = 1; s2 = 0; }
  else if (scoreSlot1 < scoreSlot2) { s1 = 0; s2 = 1; }
  else                               { s1 = 0.5; s2 = 0.5; }

  const e1 = expectedScore(r1, r2);
  const e2 = expectedScore(r2, r1);

  const newR1 = Math.max(100, r1 + K * (s1 - e1));
  const newR2 = Math.max(100, r2 + K * (s2 - e2));

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(`UPDATE users SET np_score = $1 WHERE id = $2`, [newR1.toFixed(2), p1.user_id]);
    await client.query(`UPDATE users SET np_score = $1 WHERE id = $2`, [newR2.toFixed(2), p2.user_id]);

    await client.query(`
      INSERT INTO np_score_history (user_id, match_id, score_before, score_after, change)
      VALUES ($1, $2, $3, $4, $5), ($6, $2, $7, $8, $9)
    `, [
      p1.user_id, matchId, r1.toFixed(2), newR1.toFixed(2), (newR1 - r1).toFixed(2),
      p2.user_id,           r2.toFixed(2), newR2.toFixed(2), (newR2 - r2).toFixed(2),
    ]);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('NPScore update error:', err);
  } finally {
    client.release();
  }
}

/**
 * Apply a forfeit loss to a player's NPScore.
 * Called when a player forfeits with an opponent present.
 */
export async function applyForfeitLoss(userId, matchId, opponentId) {
  const enabled = await isNpScoreEnabled();
  if (!enabled) return;

  const { rows } = await pool.query(
    `SELECT np_score FROM users WHERE id IN ($1, $2)`,
    [userId, opponentId]
  );
  const scores = Object.fromEntries(rows.map(r => [r.id, parseFloat(r.np_score) || DEFAULT_SCORE]));
  // We don't have rows keyed by id — re-query individually
  const { rows: u1 } = await pool.query(`SELECT np_score FROM users WHERE id = $1`, [userId]);
  const { rows: u2 } = await pool.query(`SELECT np_score FROM users WHERE id = $1`, [opponentId]);

  const r1 = parseFloat(u1[0]?.np_score) || DEFAULT_SCORE;
  const r2 = parseFloat(u2[0]?.np_score) || DEFAULT_SCORE;

  const e1 = expectedScore(r1, r2);
  const newR1 = Math.max(100, r1 + K * (0 - e1)); // sa = 0 (loss)

  await pool.query(`UPDATE users SET np_score = $1 WHERE id = $2`, [newR1.toFixed(2), userId]);
  await pool.query(`
    INSERT INTO np_score_history (user_id, match_id, score_before, score_after, change)
    VALUES ($1, $2, $3, $4, $5)
  `, [userId, matchId, r1.toFixed(2), newR1.toFixed(2), (newR1 - r1).toFixed(2)]);
}
