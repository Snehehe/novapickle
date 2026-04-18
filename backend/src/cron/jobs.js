import cron from 'node-cron';
import {
  runDailyMatchmaking,
  processUpForGrabs,
  expireUnclaimed,
  autoTieMatches,
  sendScoreReminders,
} from '../services/matchmaking.js';
import {
  generateTournamentBracket,
  checkTournamentDeadlines,
} from '../services/tournament.js';
import pool from '../db/index.js';
import { sendSMS } from '../services/twilio.js';
import { format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

const TZ = 'America/New_York';

export function startCronJobs() {
  // 6:00 AM Mon-Thu — run matchmaking
  cron.schedule('0 6 * * 1,2,3,4', async () => {
    console.log('[CRON] 6 AM matchmaking');
    await runDailyMatchmaking();
  }, { timezone: TZ });

  // 1:00 PM Mon-Thu — move unconfirmed to up_for_grabs
  cron.schedule('0 13 * * 1,2,3,4', async () => {
    console.log('[CRON] 1 PM up-for-grabs');
    await processUpForGrabs();
  }, { timezone: TZ });

  // 3:00 PM Mon-Thu — expire unclaimed up_for_grabs
  cron.schedule('0 15 * * 1,2,3,4', async () => {
    console.log('[CRON] 3 PM expire unclaimed');
    await expireUnclaimed();
  }, { timezone: TZ });

  // 5:55 AM daily — auto-tie matches with no score
  cron.schedule('55 5 * * *', async () => {
    console.log('[CRON] 5:55 AM auto-tie');
    await autoTieMatches();
  }, { timezone: TZ });

  // 11:00 PM daily — score reminder SMS
  cron.schedule('0 23 * * *', async () => {
    console.log('[CRON] 11 PM score reminders');
    await sendScoreReminders();
  }, { timezone: TZ });

  // 11:00 PM Thursday — generate tournament bracket
  cron.schedule('0 23 * * 4', async () => {
    console.log('[CRON] Thu 11 PM tournament bracket generation');
    await generateTournamentBracket();
  }, { timezone: TZ });

  // 5:30 PM Friday — Friday tournament confirmation reminders
  cron.schedule('30 17 * * 5', async () => {
    console.log('[CRON] Fri 5:30 PM tournament reminders');
    await sendTournamentReminders('Friday');
  }, { timezone: TZ });

  // 12:30 PM Sat — Saturday tournament confirmation reminders
  cron.schedule('30 12 * * 6', async () => {
    console.log('[CRON] Sat 12:30 PM tournament reminders');
    await sendTournamentReminders('Saturday');
  }, { timezone: TZ });

  // 12:30 PM Sun — Sunday tournament confirmation reminders
  cron.schedule('30 12 * * 0', async () => {
    console.log('[CRON] Sun 12:30 PM tournament reminders');
    await sendTournamentReminders('Sunday');
  }, { timezone: TZ });

  // Every 30 min — check tournament match deadlines
  cron.schedule('*/30 * * * *', async () => {
    await checkTournamentDeadlines();
  }, { timezone: TZ });

  console.log('Cron jobs started (America/New_York timezone)');
}

async function sendTournamentReminders(dayLabel) {
  const now = toZonedTime(new Date(), TZ);
  const todayStr = format(now, 'yyyy-MM-dd');

  const { rows } = await pool.query(`
    SELECT DISTINCT u.phone, m.time_slot
    FROM matches m
    JOIN match_slots ms ON ms.match_id = m.id
    LEFT JOIN users u ON u.id = ms.user_id
    LEFT JOIN doubles_teams dt ON dt.id = ms.team_id
    LEFT JOIN users u2 ON u2.id = dt.player1_id
    LEFT JOIN users u3 ON u3.id = dt.player2_id
    WHERE m.is_tournament = true AND m.match_date = $1 AND m.status = 'pending'
      AND ms.confirmed = false
      AND (u.phone IS NOT NULL OR u2.phone IS NOT NULL OR u3.phone IS NOT NULL)
  `, [todayStr]);

  for (const row of rows) {
    if (row.phone) {
      await sendSMS(
        row.phone,
        `🏆 NovaPickle Tournament (${dayLabel}): Your match is at ${row.time_slot}. Confirm now or you'll be disqualified! ${process.env.APP_URL}`
      );
    }
  }
  console.log(`Tournament reminders sent to ${rows.length} players`);
}
