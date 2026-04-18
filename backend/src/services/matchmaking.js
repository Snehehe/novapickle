import pool from '../db/index.js';
import { sendSMS } from './twilio.js';
import { format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

const TZ = 'America/New_York';

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function findSharedCourt(p1CourtIds, p2CourtIds, p1AnyCourtIds, p2AnyCourtIds) {
  // If either has any_court, build combined lists
  const c1 = [...p1CourtIds, ...p1AnyCourtIds];
  const c2 = [...p2CourtIds, ...p2AnyCourtIds];
  const shared = c1.filter((id) => c2.includes(id));
  if (!shared.length) return null;
  return shared[Math.floor(Math.random() * shared.length)];
}

async function getAllPublicCourtIds(client) {
  const { rows } = await client.query('SELECT id FROM courts WHERE is_private = false AND verified = true');
  return rows.map((r) => r.id);
}

export async function runDailyMatchmaking() {
  const now = toZonedTime(new Date(), TZ);
  const dayName = format(now, 'EEEE'); // Monday, Tuesday, etc.
  if (!['Monday', 'Tuesday', 'Wednesday', 'Thursday'].includes(dayName)) {
    console.log(`Matchmaking skipped — today is ${dayName}`);
    return;
  }

  const todayStr = format(now, 'yyyy-MM-dd');
  console.log(`Running matchmaking for ${todayStr} (${dayName})`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const allPublicCourts = await getAllPublicCourtIds(client);

    // --- Singles matching ---
    const singlesPool = await getSinglesPool(client, todayStr);
    const singlesMatched = await matchSingles(client, singlesPool, todayStr, allPublicCourts);
    console.log(`Singles: ${singlesMatched} matches created`);

    // --- Doubles matching ---
    const doublesMatched = await matchDoubles(client, todayStr, allPublicCourts);
    console.log(`Doubles: ${doublesMatched} matches created`);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Matchmaking error:', err);
  } finally {
    client.release();
  }
}

// Score how compatible two players are for matchmaking (higher = better)
// Returns 0–100. Used to prefer same-gender and similar-age matches.
function compatibilityScore(p1, p2) {
  let score = 50;
  if (p1.gender && p2.gender && p1.gender === p2.gender) score += 30;
  if (p1.age && p2.age) {
    const diff = Math.abs(p1.age - p2.age);
    score += Math.max(0, 20 - diff); // up to +20 for same age, drops to 0 at 20-year gap
  }
  return score;
}

async function getSinglesPool(client, todayStr) {
  const { rows } = await client.query(`
    SELECT u.id, u.first_name, u.last_name, u.phone, u.any_court, u.age, u.gender,
           COALESCE(array_agg(uc.court_id) FILTER (WHERE uc.court_id IS NOT NULL), '{}') as court_ids
    FROM users u
    LEFT JOIN user_courts uc ON uc.user_id = u.id
    WHERE u.player_type IN ('singles', 'both')
      AND u.is_banned = false
      AND u.id NOT IN (
        SELECT ms.user_id FROM match_slots ms
        JOIN matches m ON m.id = ms.match_id
        WHERE m.match_date = $1 AND m.is_tournament = false AND ms.user_id IS NOT NULL
      )
    GROUP BY u.id
  `, [todayStr]);
  return rows;
}

async function matchSingles(client, pool, todayStr, allPublicCourts) {
  const players = shuffle(pool);
  const matched = new Set();
  let count = 0;

  for (let i = 0; i < players.length; i++) {
    if (matched.has(players[i].id)) continue;

    // Find best compatible opponent with a shared court
    let bestJ = -1;
    let bestScore = -1;
    let bestCourt = null;

    for (let j = i + 1; j < players.length; j++) {
      if (matched.has(players[j].id)) continue;

      const p1Courts = players[i].court_ids;
      const p2Courts = players[j].court_ids;
      const p1Any = players[i].any_court ? allPublicCourts : [];
      const p2Any = players[j].any_court ? allPublicCourts : [];

      const sharedCourtId = findSharedCourt(p1Courts, p2Courts, p1Any, p2Any);
      if (sharedCourtId) {
        const score = compatibilityScore(players[i], players[j]);
        if (score > bestScore) {
          bestScore = score;
          bestJ = j;
          bestCourt = sharedCourtId;
        }
      }
    }

    if (bestJ !== -1) {
      await createMatch(client, 'singles', bestCourt, todayStr, players[i].id, players[bestJ].id, null, null);
      matched.add(players[i].id);
      matched.add(players[bestJ].id);
      count++;
    }
  }
  return count;
}

async function matchDoubles(client, todayStr, allPublicCourts) {
  // Get active doubles teams not yet matched today
  const { rows: teamsPool } = await client.query(`
    SELECT dt.id, dt.team_name, dt.player1_id, dt.player2_id,
           u1.phone as p1_phone, u2.phone as p2_phone,
           u1.any_court as p1_any_court, u2.any_court as p2_any_court,
           COALESCE(array_agg(DISTINCT uc1.court_id) FILTER (WHERE uc1.court_id IS NOT NULL), '{}') as p1_courts,
           COALESCE(array_agg(DISTINCT uc2.court_id) FILTER (WHERE uc2.court_id IS NOT NULL), '{}') as p2_courts
    FROM doubles_teams dt
    JOIN users u1 ON u1.id = dt.player1_id
    JOIN users u2 ON u2.id = dt.player2_id
    LEFT JOIN user_courts uc1 ON uc1.user_id = dt.player1_id
    LEFT JOIN user_courts uc2 ON uc2.user_id = dt.player2_id
    WHERE dt.active = true
      AND u1.player_type IN ('doubles', 'both') AND u1.is_banned = false
      AND u2.player_type IN ('doubles', 'both') AND u2.is_banned = false
      AND dt.id NOT IN (
        SELECT ms.team_id FROM match_slots ms
        JOIN matches m ON m.id = ms.match_id
        WHERE m.match_date = $1 AND m.is_tournament = false AND ms.team_id IS NOT NULL
      )
    GROUP BY dt.id, u1.phone, u2.phone, u1.any_court, u2.any_court
  `, [todayStr]);

  // Get any_doubles singles players not yet matched today
  const { rows: anyDoublesPool } = await client.query(`
    SELECT u.id, u.phone, u.any_court,
           COALESCE(array_agg(uc.court_id) FILTER (WHERE uc.court_id IS NOT NULL), '{}') as court_ids
    FROM users u
    LEFT JOIN user_courts uc ON uc.user_id = u.id
    WHERE u.any_doubles = true AND u.is_banned = false
      AND u.id NOT IN (
        SELECT ms.user_id FROM match_slots ms
        JOIN matches m ON m.id = ms.match_id
        WHERE m.match_date = $1 AND m.is_tournament = false AND ms.user_id IS NOT NULL
      )
    GROUP BY u.id
  `, [todayStr]);

  // Pair up any_doubles singles as ad-hoc teams
  const adHocTeams = [];
  const anyDoublersShuffled = shuffle(anyDoublesPool);
  for (let i = 0; i + 1 < anyDoublersShuffled.length; i += 2) {
    adHocTeams.push({
      isAdHoc: true,
      player1: anyDoublersShuffled[i],
      player2: anyDoublersShuffled[i + 1],
    });
  }

  // Build combined team list
  const allTeams = shuffle([
    ...teamsPool.map((t) => ({
      isAdHoc: false,
      teamId: t.id,
      p1Id: t.player1_id,
      p2Id: t.player2_id,
      courts: [...new Set([...t.p1_courts, ...t.p2_courts,
        ...(t.p1_any_court ? allPublicCourts : []),
        ...(t.p2_any_court ? allPublicCourts : [])])],
    })),
    ...adHocTeams.map((t) => ({
      isAdHoc: true,
      p1Id: t.player1.id,
      p2Id: t.player2.id,
      courts: [...new Set([...t.player1.court_ids, ...t.player2.court_ids,
        ...(t.player1.any_court ? allPublicCourts : []),
        ...(t.player2.any_court ? allPublicCourts : [])])],
    })),
  ]);

  const matched = new Set();
  let count = 0;

  for (let i = 0; i < allTeams.length; i++) {
    const key1 = allTeams[i].teamId || `${allTeams[i].p1Id}_${allTeams[i].p2Id}`;
    if (matched.has(key1)) continue;
    for (let j = i + 1; j < allTeams.length; j++) {
      const key2 = allTeams[j].teamId || `${allTeams[j].p1Id}_${allTeams[j].p2Id}`;
      if (matched.has(key2)) continue;

      const shared = allTeams[i].courts.filter((id) => allTeams[j].courts.includes(id));
      if (shared.length) {
        const courtId = shared[Math.floor(Math.random() * shared.length)];

        let team1Id = allTeams[i].teamId || null;
        let team2Id = allTeams[j].teamId || null;

        // For ad-hoc, pass user IDs directly
        const s1User = allTeams[i].isAdHoc ? null : null;
        const s2User = allTeams[j].isAdHoc ? null : null;

        await createDoublesMatch(client, courtId, todayStr, allTeams[i], allTeams[j], team1Id, team2Id);
        matched.add(key1);
        matched.add(key2);
        count++;
        break;
      }
    }
  }
  return count;
}

async function createMatch(client, type, courtId, matchDate, user1Id, user2Id, team1Id, team2Id) {
  const { rows } = await client.query(
    `INSERT INTO matches (type, court_id, match_date, status) VALUES ($1, $2, $3, 'pending') RETURNING id`,
    [type, courtId, matchDate]
  );
  const matchId = rows[0].id;

  await client.query(
    `INSERT INTO match_slots (match_id, slot_number, user_id, team_id) VALUES ($1, 1, $2, $3), ($1, 2, $4, $5)`,
    [matchId, user1Id || null, team1Id || null, user2Id || null, team2Id || null]
  );

  // Send SMS notifications
  await sendMatchNotifications(client, matchId);
  return matchId;
}

async function createDoublesMatch(client, courtId, matchDate, team1, team2) {
  const { rows } = await client.query(
    `INSERT INTO matches (type, court_id, match_date, status) VALUES ('doubles', $1, $2, 'pending') RETURNING id`,
    [courtId, matchDate]
  );
  const matchId = rows[0].id;

  // slot1
  if (team1.isAdHoc) {
    await client.query(
      `INSERT INTO match_slots (match_id, slot_number, user_id) VALUES ($1, 1, $2)`,
      [matchId, team1.p1Id]
    );
    // Also record p2 as part of the match via a second slot - for ad-hoc we just store both user_ids in separate rows isn't ideal
    // Actually for doubles ad-hoc, let's store them as separate user entries but same slot conceptually
    // We'll store p1 in slot 1 and track p2 via a team created ad-hoc
    // Let's create an ad-hoc team record first
    const teamName = 'Ad-hoc Team';
    const { rows: teamRows } = await client.query(
      `INSERT INTO doubles_teams (team_name, player1_id, player2_id, active) VALUES ($1, $2, $3, false) RETURNING id`,
      [teamName, team1.p1Id, team1.p2Id]
    );
    await client.query(`UPDATE match_slots SET team_id = $1, user_id = NULL WHERE match_id = $2 AND slot_number = 1`, [teamRows[0].id, matchId]);
  } else {
    await client.query(
      `INSERT INTO match_slots (match_id, slot_number, team_id) VALUES ($1, 1, $2)`,
      [matchId, team1.teamId]
    );
  }

  // slot2
  if (team2.isAdHoc) {
    const teamName = 'Ad-hoc Team';
    const { rows: teamRows } = await client.query(
      `INSERT INTO doubles_teams (team_name, player1_id, player2_id, active) VALUES ($1, $2, $3, false) RETURNING id`,
      [teamName, team2.p1Id, team2.p2Id]
    );
    await client.query(
      `INSERT INTO match_slots (match_id, slot_number, team_id) VALUES ($1, 2, $2)`,
      [matchId, teamRows[0].id]
    );
  } else {
    await client.query(
      `INSERT INTO match_slots (match_id, slot_number, team_id) VALUES ($1, 2, $2)`,
      [matchId, team2.teamId]
    );
  }

  await sendMatchNotifications(client, matchId);
  return matchId;
}

async function sendMatchNotifications(client, matchId) {
  const { rows } = await client.query(`
    SELECT m.type, m.match_date, c.name as court_name,
           ms.slot_number, ms.user_id, ms.team_id,
           u.phone as user_phone, u.first_name,
           u2.phone as p1_phone, u3.phone as p2_phone,
           dt.team_name
    FROM matches m
    JOIN courts c ON c.id = m.court_id
    JOIN match_slots ms ON ms.match_id = m.id
    LEFT JOIN users u ON u.id = ms.user_id
    LEFT JOIN doubles_teams dt ON dt.id = ms.team_id
    LEFT JOIN users u2 ON u2.id = dt.player1_id
    LEFT JOIN users u3 ON u3.id = dt.player2_id
    WHERE m.id = $1
  `, [matchId]);

  const dateStr = rows[0]?.match_date ? format(new Date(rows[0].match_date), 'EEEE, MMM d') : '';
  const courtName = rows[0]?.court_name || 'your court';

  const phones = new Set();
  for (const row of rows) {
    if (row.user_phone) phones.add(row.user_phone);
    if (row.p1_phone) phones.add(row.p1_phone);
    if (row.p2_phone) phones.add(row.p2_phone);
  }

  // Get opponent info
  const slot1 = rows.find((r) => r.slot_number === 1);
  const slot2 = rows.find((r) => r.slot_number === 2);
  const s1Name = slot1?.team_name || `${slot1?.first_name || 'Player'}`;
  const s2Name = slot2?.team_name || `${slot2?.first_name || 'Player'}`;

  for (const phone of phones) {
    const opponentName = rows.find((r) => (r.user_phone === phone || r.p1_phone === phone || r.p2_phone === phone) && r.slot_number === 1)
      ? s2Name
      : s1Name;
    await sendSMS(
      phone,
      `🏓 NovaPickle: Your ${rows[0]?.type} match is set for ${dateStr}!\n${s1Name} vs ${s2Name} at ${courtName}.\nConfirm or forfeit by 1 PM at ${process.env.APP_URL}`
    );
  }

  // Create in-app notifications
  for (const row of rows) {
    const userId = row.user_id;
    if (userId) {
      await client.query(
        `INSERT INTO notifications (user_id, type, message, data) VALUES ($1, 'match_assigned', $2, $3)`,
        [userId, `Your ${rows[0]?.type} match is set for ${dateStr} at ${courtName}. Confirm or forfeit by 1 PM.`,
          JSON.stringify({ matchId })]
      );
    }
  }
}

export async function processUpForGrabs() {
  const now = toZonedTime(new Date(), TZ);
  const todayStr = format(now, 'yyyy-MM-dd');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Find pending matches where at least one side has forfeited, or neither confirmed by 1 PM
    const { rows: matches } = await client.query(`
      SELECT m.id, m.type, m.court_id, m.match_date,
             ms1.confirmed as s1_confirmed, ms1.forfeited as s1_forfeited, ms1.user_id as s1_user, ms1.team_id as s1_team,
             ms2.confirmed as s2_confirmed, ms2.forfeited as s2_forfeited, ms2.user_id as s2_user, ms2.team_id as s2_team
      FROM matches m
      JOIN match_slots ms1 ON ms1.match_id = m.id AND ms1.slot_number = 1
      JOIN match_slots ms2 ON ms2.match_id = m.id AND ms2.slot_number = 2
      WHERE m.match_date = $1 AND m.status = 'pending' AND m.is_tournament = false
    `, [todayStr]);

    let upgCount = 0;
    for (const match of matches) {
      const bothForfeited = match.s1_forfeited && match.s2_forfeited;
      const oneForfeited = match.s1_forfeited || match.s2_forfeited;
      const neitherConfirmed = !match.s1_confirmed && !match.s2_confirmed;

      if (bothForfeited) {
        // Both forfeit → both auto-loss, expired
        await client.query(`UPDATE matches SET status = 'expired' WHERE id = $1`, [match.id]);
      } else if (oneForfeited) {
        // One forfeited → that side auto-loss, match goes up_for_grabs for their slot
        await client.query(`UPDATE matches SET status = 'up_for_grabs' WHERE id = $1`, [match.id]);
        upgCount++;
      } else if (neitherConfirmed) {
        // Neither confirmed → up_for_grabs
        await client.query(`UPDATE matches SET status = 'up_for_grabs' WHERE id = $1`, [match.id]);
        // Clear both slots
        await client.query(`UPDATE match_slots SET user_id = NULL, team_id = NULL, confirmed = false WHERE match_id = $1`, [match.id]);
        upgCount++;
      }
    }

    // Notify eligible unmatched players about up_for_grabs
    if (upgCount > 0) {
      const { rows: unmatched } = await client.query(`
        SELECT DISTINCT u.phone FROM users u
        WHERE u.is_banned = false
          AND u.id NOT IN (
            SELECT ms.user_id FROM match_slots ms
            JOIN matches m ON m.id = ms.match_id
            WHERE m.match_date = $1 AND ms.user_id IS NOT NULL
          )
          AND u.phone IS NOT NULL
      `, [todayStr]);

      for (const { phone } of unmatched) {
        await sendSMS(phone, `🏓 NovaPickle: Matches just opened up! Check the app to claim an open slot before 3 PM. ${process.env.APP_URL}`);
      }
    }

    await client.query('COMMIT');
    console.log(`Up-for-grabs processed: ${upgCount} matches opened`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Up-for-grabs error:', err);
  } finally {
    client.release();
  }
}

export async function expireUnclaimed() {
  const now = toZonedTime(new Date(), TZ);
  const todayStr = format(now, 'yyyy-MM-dd');

  await pool.query(`
    UPDATE matches SET status = 'expired'
    WHERE match_date = $1 AND status = 'up_for_grabs' AND is_tournament = false
  `, [todayStr]);
  console.log('Expired unclaimed up_for_grabs matches');
}

export async function autoTieMatches() {
  const now = toZonedTime(new Date(), TZ);
  const todayStr = format(now, 'yyyy-MM-dd');

  const { rows: unscored } = await pool.query(`
    SELECT m.id FROM matches m
    WHERE m.match_date < $1 AND m.status IN ('confirmed', 'claimed')
      AND m.id NOT IN (SELECT match_id FROM scores)
  `, [todayStr]);

  for (const match of unscored) {
    await pool.query(
      `INSERT INTO scores (match_id, submitted_by_user_id, score_slot1, score_slot2, confirmed_by_loser, submitted_at)
       SELECT $1, (SELECT ms.user_id FROM match_slots ms WHERE ms.match_id = $1 AND ms.user_id IS NOT NULL LIMIT 1),
              0, 0, true, NOW()
       ON CONFLICT (match_id) DO NOTHING`,
      [match.id]
    );
    await pool.query(`UPDATE matches SET status = 'completed' WHERE id = $1`, [match.id]);
  }
  console.log(`Auto-tied ${unscored.length} matches`);
}

export async function sendScoreReminders() {
  const now = toZonedTime(new Date(), TZ);
  const todayStr = format(now, 'yyyy-MM-dd');

  const { rows } = await pool.query(`
    SELECT DISTINCT u.phone FROM users u
    JOIN match_slots ms ON ms.user_id = u.id
    JOIN matches m ON m.id = ms.match_id
    WHERE m.match_date = $1 AND m.status IN ('confirmed', 'claimed')
      AND m.id NOT IN (SELECT match_id FROM scores)
      AND u.phone IS NOT NULL
  `, [todayStr]);

  for (const { phone } of rows) {
    await sendSMS(phone, `🏓 NovaPickle: Don't forget to enter your match score before 6 AM! ${process.env.APP_URL}`);
  }
  console.log(`Score reminders sent to ${rows.length} players`);
}
