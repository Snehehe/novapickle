import pool from '../db/index.js';
import { sendSMS } from './twilio.js';
import { format, addDays, startOfWeek } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

const TZ = 'America/New_York';

// Slot schedules per day
const FRIDAY_SLOTS = ['18:00', '19:00', '20:00', '21:00', '22:00'];
const WEEKEND_SLOTS = ['12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'];

export async function generateTournamentBracket() {
  const now = toZonedTime(new Date(), TZ);
  const monday = startOfWeek(now, { weekStartsOn: 1 }); // This Monday
  const thursdayStr = format(addDays(monday, 3), 'yyyy-MM-dd');
  const fridayStr = format(addDays(monday, 4), 'yyyy-MM-dd');
  const saturdayStr = format(addDays(monday, 5), 'yyyy-MM-dd');
  const sundayStr = format(addDays(monday, 6), 'yyyy-MM-dd');

  const weekStart = format(monday, 'yyyy-MM-dd');
  const weekEnd = sundayStr;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Check if bracket already generated this week
    const { rows: existing } = await client.query(
      'SELECT id FROM tournament_weeks WHERE week_start = $1',
      [weekStart]
    );
    if (existing.length > 0) {
      console.log('Tournament bracket already generated for this week');
      await client.query('ROLLBACK');
      return;
    }

    const weekStartStr = format(monday, 'yyyy-MM-dd');

    // ── Collect ALL singles players who played Mon-Thu, sorted by wins ────────
    const { rows: allSingles } = await client.query(`
      SELECT u.id as user_id, NULL::uuid as team_id,
             u.first_name || ' ' || u.last_name as display_name,
             COUNT(CASE WHEN
               (ms2.forfeited = true AND ms.forfeited = false) OR
               (s.confirmed_by_loser = true AND ms.slot_number = 1 AND s.score_slot1 > s.score_slot2) OR
               (s.confirmed_by_loser = true AND ms.slot_number = 2 AND s.score_slot2 > s.score_slot1)
             THEN 1 END) as wins,
             COUNT(DISTINCT m.id) as total_played
      FROM users u
      JOIN match_slots ms ON ms.user_id = u.id
      JOIN matches m ON m.id = ms.match_id AND m.type = 'singles'
        AND m.is_tournament = false AND m.match_date >= $1 AND m.match_date <= $2
      JOIN match_slots ms2 ON ms2.match_id = m.id AND ms2.slot_number != ms.slot_number
      LEFT JOIN scores s ON s.match_id = m.id AND s.confirmed_by_loser = true
      WHERE u.player_type IN ('singles', 'both') AND u.is_banned = false
      GROUP BY u.id
      HAVING COUNT(DISTINCT m.id) > 0
      ORDER BY wins DESC,
               (COUNT(CASE WHEN
                 (ms2.forfeited = true AND ms.forfeited = false) OR
                 (s.confirmed_by_loser = true AND ms.slot_number = 1 AND s.score_slot1 > s.score_slot2) OR
                 (s.confirmed_by_loser = true AND ms.slot_number = 2 AND s.score_slot2 > s.score_slot1)
               THEN 1 END)::float / NULLIF(COUNT(DISTINCT m.id), 0)) DESC
    `, [weekStartStr, thursdayStr]);

    // ── Collect ALL doubles teams that played Mon-Thu, sorted by wins ─────────
    const { rows: allDoubles } = await client.query(`
      SELECT NULL::uuid as user_id, dt.id as team_id, dt.team_name as display_name,
             COUNT(CASE WHEN
               (ms2.forfeited = true AND ms.forfeited = false) OR
               (s.confirmed_by_loser = true AND ms.slot_number = 1 AND s.score_slot1 > s.score_slot2) OR
               (s.confirmed_by_loser = true AND ms.slot_number = 2 AND s.score_slot2 > s.score_slot1)
             THEN 1 END) as wins,
             COUNT(DISTINCT m.id) as total_played
      FROM doubles_teams dt
      JOIN match_slots ms ON ms.team_id = dt.id
      JOIN matches m ON m.id = ms.match_id AND m.type = 'doubles'
        AND m.is_tournament = false AND m.match_date >= $1 AND m.match_date <= $2
      JOIN match_slots ms2 ON ms2.match_id = m.id AND ms2.slot_number != ms.slot_number
      LEFT JOIN scores s ON s.match_id = m.id AND s.confirmed_by_loser = true
      WHERE dt.active = true
      GROUP BY dt.id
      HAVING COUNT(DISTINCT m.id) > 0
      ORDER BY wins DESC,
               (COUNT(CASE WHEN
                 (ms2.forfeited = true AND ms.forfeited = false) OR
                 (s.confirmed_by_loser = true AND ms.slot_number = 1 AND s.score_slot1 > s.score_slot2) OR
                 (s.confirmed_by_loser = true AND ms.slot_number = 2 AND s.score_slot2 > s.score_slot1)
               THEN 1 END)::float / NULLIF(COUNT(DISTINCT m.id), 0)) DESC
    `, [weekStartStr, thursdayStr]);

    // Sort all participants by wins DESC, win-pct DESC
    const allParticipants = [...allSingles, ...allDoubles]
      .map(r => ({ ...r, wins: parseInt(r.wins), total: parseInt(r.total_played) }))
      .sort((a, b) => b.wins - a.wins || (b.wins / (b.total || 1)) - (a.wins / (a.total || 1)));

    // Separate true qualifiers (3+ wins) from standings fill-ins
    const qualifiers = allParticipants.filter(p => p.wins >= 3);
    const standingsFill = allParticipants.filter(p => p.wins < 3);

    // Fill to minimum 8, but never exceed 32
    const MIN_BRACKET_SIZE = 8;
    const combinedSeeds = [...qualifiers];
    for (const p of standingsFill) {
      if (combinedSeeds.length >= Math.max(MIN_BRACKET_SIZE, qualifiers.length)) break;
      combinedSeeds.push(p);
    }

    if (combinedSeeds.length < 2) {
      console.log('Not enough players for tournament');
      await client.query('ROLLBACK');
      return;
    }

    // Create tournament week
    const { rows: twRows } = await client.query(
      `INSERT INTO tournament_weeks (week_start, week_end, status) VALUES ($1, $2, 'active') RETURNING id`,
      [weekStart, weekEnd]
    );
    const tournamentWeekId = twRows[0].id;

    // ── Build bracket with top seeds getting byes ─────────────────────────────
    const bracketSize = Math.pow(2, Math.ceil(Math.log2(Math.max(combinedSeeds.length, 2))));
    const numByes = bracketSize - combinedSeeds.length;

    // Arrange seeds: top seeds paired with null (bye), bottom seeds paired together
    const seeds = [];
    for (let i = 0; i < numByes; i++) {
      seeds.push(combinedSeeds[i]);   // top seed
      seeds.push(null);               // bye slot
    }
    for (let i = numByes; i < combinedSeeds.length; i++) {
      seeds.push(combinedSeeds[i]);
    }

    const rounds = [];
    let currentRound = seeds;
    let roundNum = 1;
    let fridaySlotIdx = 0;
    let satSlotIdx = 0;
    let sunSlotIdx = 0;

    while (currentRound.length > 1) {
      const roundMatches = [];
      for (let i = 0; i < currentRound.length; i += 2) {
        const p1 = currentRound[i];
        const p2 = currentRound[i + 1];

        // Determine date + time slot
        let matchDate, timeSlot;
        const totalRounds = Math.log2(bracketSize);
        const isFirstRound = roundNum === 1;
        const isSemiFinal = roundNum === totalRounds - 1;
        const isFinal = roundNum === totalRounds;

        if (isFirstRound) {
          matchDate = fridayStr;
          timeSlot = FRIDAY_SLOTS[fridaySlotIdx % FRIDAY_SLOTS.length];
          fridaySlotIdx++;
        } else if (isSemiFinal || isFinal) {
          matchDate = sundayStr;
          timeSlot = WEEKEND_SLOTS[sunSlotIdx % WEEKEND_SLOTS.length];
          sunSlotIdx++;
        } else {
          matchDate = saturdayStr;
          timeSlot = WEEKEND_SLOTS[satSlotIdx % WEEKEND_SLOTS.length];
          satSlotIdx++;
        }

        // Pick a court for tournament (just use first available)
        const { rows: courts } = await client.query(
          'SELECT id FROM courts WHERE is_private = false AND verified = true LIMIT 1'
        );
        const courtId = courts[0]?.id;
        if (!courtId) continue;

        // Handle byes
        if (!p1 || !p2) {
          roundMatches.push({ bye: true, winner: p1 || p2 });
          continue;
        }

        const { rows: matchRows } = await client.query(
          `INSERT INTO matches (type, court_id, match_date, time_slot, status, is_tournament, tournament_round, tournament_week_id)
           VALUES ($1, $2, $3, $4, 'pending', true, $5, $6) RETURNING id`,
          [p1.team_id ? 'doubles' : 'singles', courtId, matchDate, timeSlot, roundNum, tournamentWeekId]
        );
        const matchId = matchRows[0].id;

        await client.query(
          `INSERT INTO match_slots (match_id, slot_number, user_id, team_id) VALUES ($1, 1, $2, $3), ($1, 2, $4, $5)`,
          [matchId, p1.user_id || null, p1.team_id || null, p2.user_id || null, p2.team_id || null]
        );

        roundMatches.push({ matchId, p1, p2, date: matchDate, time: timeSlot });
      }

      rounds.push({ round: roundNum, matches: roundMatches });
      roundNum++;
      // Winners advance (simplified - set as null placeholders for now)
      currentRound = roundMatches.map((m) => m.bye ? m.winner : null);
    }

    const bracketJson = { rounds, qualifiers: qualifiers.length, totalSeeds: combinedSeeds.length, bracketSize };
    await client.query(`UPDATE tournament_weeks SET bracket_json = $1 WHERE id = $2`, [JSON.stringify(bracketJson), tournamentWeekId]);

    // Send SMS to all participants
    for (const q of combinedSeeds) {
      const phones = [];
      if (q.user_id) {
        const { rows } = await client.query('SELECT phone FROM users WHERE id = $1', [q.user_id]);
        if (rows[0]) phones.push(rows[0].phone);
      } else if (q.team_id) {
        const { rows } = await client.query(`
          SELECT u1.phone, u2.phone as p2_phone FROM doubles_teams dt
          JOIN users u1 ON u1.id = dt.player1_id JOIN users u2 ON u2.id = dt.player2_id
          WHERE dt.id = $1`, [q.team_id]);
        if (rows[0]) { phones.push(rows[0].phone); phones.push(rows[0].p2_phone); }
      }
      for (const phone of phones) {
        const isQualifier = qualifiers.some(q2 => (q2.user_id && q2.user_id === q.user_id) || (q2.team_id && q2.team_id === q.team_id));
        await sendSMS(phone, isQualifier
          ? `🏆 NovaPickle Tournament! You qualified with ${q.wins} wins. First match Friday at ${process.env.APP_URL}`
          : `🏆 NovaPickle Tournament! You've been seeded in the bracket. First match Friday at ${process.env.APP_URL}`);
      }

      // In-app notification
      if (q.user_id) {
        const isQ = qualifiers.some(q2 => q2.user_id === q.user_id);
        const msg = isQ
          ? `You've qualified for this week's tournament with ${q.wins} wins! First match is Friday.`
          : `You've been seeded into this week's tournament from the standings! First match is Friday.`;
        await client.query(
          `INSERT INTO notifications (user_id, type, message, data) VALUES ($1, 'tournament_qualified', $2, $3)`,
          [q.user_id, msg, JSON.stringify({ tournamentWeekId })]
        );
      }
    }

    await client.query('COMMIT');
    console.log(`Tournament bracket generated: ${qualifiers.length} qualifiers + ${combinedSeeds.length - qualifiers.length} standing fill-ins, ${bracketSize}-slot bracket (${numByes} byes for top seeds)`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Tournament generation error:', err);
  } finally {
    client.release();
  }
}

export async function getCurrentTournament() {
  const now = toZonedTime(new Date(), TZ);
  const weekStart = format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');

  const { rows } = await pool.query(
    `SELECT tw.*,
            cb.display_name as champion_name, cb.active as has_champion
     FROM tournament_weeks tw
     LEFT JOIN champion_banner cb ON cb.tournament_week_id = tw.id AND cb.active = true
     WHERE tw.week_start = $1`,
    [weekStart]
  );

  if (!rows[0]) return null;

  const tw = rows[0];
  const { rows: matches } = await pool.query(`
    SELECT m.id, m.type, m.match_date, m.time_slot, m.status, m.tournament_round,
           c.name as court_name,
           ms1.user_id as s1_user_id, ms1.team_id as s1_team_id, ms1.confirmed as s1_confirmed, ms1.forfeited as s1_forfeited,
           ms2.user_id as s2_user_id, ms2.team_id as s2_team_id, ms2.confirmed as s2_confirmed, ms2.forfeited as s2_forfeited,
           u1.first_name || ' ' || u1.last_name as s1_user_name,
           u2.first_name || ' ' || u2.last_name as s2_user_name,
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
    WHERE m.tournament_week_id = $1
    ORDER BY m.tournament_round, m.time_slot
  `, [tw.id]);

  return { ...tw, matches };
}

export async function checkTournamentDeadlines() {
  const now = toZonedTime(new Date(), TZ);
  const nowStr = format(now, 'yyyy-MM-dd HH:mm');

  const { rows: pendingMatches } = await pool.query(`
    SELECT m.id, m.time_slot, m.match_date, m.tournament_week_id,
           ms1.confirmed as s1_confirmed, ms2.confirmed as s2_confirmed,
           ms1.user_id as s1_user, ms1.team_id as s1_team,
           ms2.user_id as s2_user, ms2.team_id as s2_team
    FROM matches m
    JOIN match_slots ms1 ON ms1.match_id = m.id AND ms1.slot_number = 1
    JOIN match_slots ms2 ON ms2.match_id = m.id AND ms2.slot_number = 2
    WHERE m.is_tournament = true AND m.status = 'pending'
      AND (m.match_date || ' ' || m.time_slot)::timestamp < NOW() AT TIME ZONE 'America/New_York'
  `);

  for (const match of pendingMatches) {
    const s1ok = match.s1_confirmed;
    const s2ok = match.s2_confirmed;

    if (!s1ok && !s2ok) {
      // Neither confirmed — loss for both
      await pool.query(`UPDATE match_slots SET forfeited = true WHERE match_id = $1`, [match.id]);
      await pool.query(`UPDATE matches SET status = 'expired' WHERE id = $1`, [match.id]);
    } else if (!s1ok) {
      await pool.query(`UPDATE match_slots SET forfeited = true WHERE match_id = $1 AND slot_number = 1`, [match.id]);
      await pool.query(`UPDATE matches SET status = 'completed' WHERE id = $1`, [match.id]);
    } else if (!s2ok) {
      await pool.query(`UPDATE match_slots SET forfeited = true WHERE match_id = $1 AND slot_number = 2`, [match.id]);
      await pool.query(`UPDATE matches SET status = 'completed' WHERE id = $1`, [match.id]);
    }
  }

  // Check score deadlines (1 hour after time_slot)
  const { rows: scoreDeadlines } = await pool.query(`
    SELECT m.id FROM matches m
    WHERE m.is_tournament = true AND m.status = 'completed'
      AND m.id NOT IN (SELECT match_id FROM scores)
      AND (m.match_date || ' ' || m.time_slot)::timestamp + INTERVAL '1 hour' < NOW() AT TIME ZONE 'America/New_York'
  `);

  for (const match of scoreDeadlines) {
    // Auto-forfeit both — loss for both
    await pool.query(`UPDATE match_slots SET forfeited = true WHERE match_id = $1`, [match.id]);
  }
}

export async function getActiveBanner() {
  const { rows } = await pool.query(
    'SELECT * FROM champion_banner WHERE active = true ORDER BY crowned_at DESC LIMIT 1'
  );
  return rows[0] || null;
}
