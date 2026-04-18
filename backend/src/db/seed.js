import pg from 'pg';
import bcrypt from 'bcrypt';

const { Pool } = pg;

function getSeedPool() {
  return new Pool({ connectionString: process.env.DATABASE_URL });
}

const COURTS = [
  { name: 'Hal & Berni Hanson Regional Park — Court 1', address: 'Sterling, VA (near basketball courts)', lat: 38.97400467988527, lng: -77.55253549866077, indoor: false, num_courts: 1 },
  { name: 'Hal & Berni Hanson Regional Park — Court 2', address: 'Sterling, VA', lat: 38.971510696723236, lng: -77.55431648534622, indoor: false, num_courts: 1 },
  { name: 'Brambleton Park (Legacy Park)', address: 'Brambleton, VA', lat: 38.98267450872701, lng: -77.53164022208794, indoor: false, num_courts: 2 },
  { name: 'Potomac Green Neighborhood Park', address: 'Ashburn, VA', lat: 39.0437, lng: -77.4875, indoor: false, num_courts: 2 },
];

// Test accounts — all use password: Test1234!
const TEST_USERS = [
  { first: 'Alex',    last: 'Johnson',   email: 'alex.johnson@test.com',    phone: '+15550000101', type: 'singles', skill: 'intermediate' },
  { first: 'Maria',   last: 'Garcia',    email: 'maria.garcia@test.com',     phone: '+15550000102', type: 'singles', skill: 'advanced' },
  { first: 'Tyler',   last: 'Brown',     email: 'tyler.brown@test.com',      phone: '+15550000103', type: 'singles', skill: 'beginner' },
  { first: 'Sarah',   last: 'Kim',       email: 'sarah.kim@test.com',        phone: '+15550000104', type: 'both',    skill: 'intermediate' },
  { first: 'James',   last: 'Wilson',    email: 'james.wilson@test.com',     phone: '+15550000105', type: 'singles', skill: 'advanced' },
  { first: 'Emma',    last: 'Davis',     email: 'emma.davis@test.com',       phone: '+15550000106', type: 'both',    skill: 'beginner' },
  { first: 'Chris',   last: 'Martinez',  email: 'chris.martinez@test.com',   phone: '+15550000107', type: 'doubles', skill: 'intermediate' },
  { first: 'Mike',    last: 'Thompson',  email: 'mike.thompson@test.com',    phone: '+15550000108', type: 'doubles', skill: 'intermediate' },
  { first: 'Lisa',    last: 'Anderson',  email: 'lisa.anderson@test.com',    phone: '+15550000109', type: 'doubles', skill: 'advanced' },
  { first: 'Rachel',  last: 'White',     email: 'rachel.white@test.com',     phone: '+15550000110', type: 'doubles', skill: 'advanced' },
  { first: 'Jordan',  last: 'Lee',       email: 'jordan.lee@test.com',       phone: '+15550000111', type: 'both',    skill: 'intermediate', anyDoubles: true },
  { first: 'Casey',   last: 'Taylor',    email: 'casey.taylor@test.com',     phone: '+15550000112', type: 'both',    skill: 'beginner',     anyDoubles: true },
];

export async function seedDb() {
  const pool = getSeedPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // ── Courts ──────────────────────────────────────────────────────────────
    // Upsert each seeded court by name so coordinate corrections ship automatically
    // when the API restarts. A prior seed (with approximate coords) is overwritten.
    const PRIOR_NAMES = {
      'Brambleton Park (Legacy Park)': ['Brambleton Regional Park'],
    };
    let courtIds = [];
    for (const court of COURTS) {
      const aliases = [court.name, ...(PRIOR_NAMES[court.name] || [])];
      const { rows: existing } = await client.query(
        `SELECT id FROM courts WHERE name = ANY($1) AND added_by_user_id IS NULL LIMIT 1`,
        [aliases]
      );
      if (existing[0]) {
        const { rows } = await client.query(
          `UPDATE courts
             SET name = $1, address = $2, lat = $3, lng = $4,
                 indoor = $5, num_courts = $6, verified = true
           WHERE id = $7
           RETURNING id`,
          [court.name, court.address, court.lat, court.lng, court.indoor, court.num_courts, existing[0].id]
        );
        courtIds.push(rows[0].id);
      } else {
        const { rows } = await client.query(
          `INSERT INTO courts (name, address, lat, lng, indoor, num_courts, is_private, verified)
           VALUES ($1, $2, $3, $4, $5, $6, false, true) RETURNING id`,
          [court.name, court.address, court.lat, court.lng, court.indoor, court.num_courts]
        );
        courtIds.push(rows[0].id);
      }
    }
    console.log(`Seeded/updated ${COURTS.length} Loudoun County courts`);

    // ── Admin account ────────────────────────────────────────────────────────
    const masterEmail = process.env.MASTER_EMAIL;
    if (masterEmail) {
      const { rows: existing } = await client.query('SELECT id FROM users WHERE email = $1', [masterEmail]);
      if (existing.length === 0) {
        const adminPassword = process.env.ADMIN_PASSWORD;
        if (!adminPassword) throw new Error('ADMIN_PASSWORD env var must be set when MASTER_EMAIL is configured');
        const hash = await bcrypt.hash(adminPassword, 12);
        await client.query(
          `INSERT INTO users (first_name, last_name, email, password_hash, phone, player_type, skill_level, is_admin, any_court)
           VALUES ('Admin', 'NovaPickle', $1, $2, '+10000000000', 'both', 'advanced', true, true)`,
          [masterEmail, hash]
        );
        console.log(`Admin seeded for ${masterEmail}`);
      } else {
        await client.query('UPDATE users SET is_admin = true WHERE email = $1', [masterEmail]);
      }
    }

    // ── Test accounts (dev/staging only) ─────────────────────────────────────
    const { rows: existingTest } = await client.query(`SELECT COUNT(*) FROM users WHERE email LIKE '%@test.com'`);
    if (process.env.NODE_ENV !== 'production' && parseInt(existingTest[0].count) === 0 && courtIds.length > 0) {
      const testHash = await bcrypt.hash('Test1234!', 12);
      const createdIds = {};

      for (const u of TEST_USERS) {
        const { rows } = await client.query(
          `INSERT INTO users (first_name, last_name, email, password_hash, phone, player_type, skill_level, any_court, any_doubles)
           VALUES ($1, $2, $3, $4, $5, $6, $7, false, $8) RETURNING id`,
          [u.first, u.last, u.email, testHash, u.phone, u.type, u.skill, u.anyDoubles || false]
        );
        createdIds[u.email] = rows[0].id;

        // Give each test user 2–3 preferred courts
        const assignedCourts = courtIds.slice(0, 3);
        for (const courtId of assignedCourts) {
          await client.query(
            'INSERT INTO user_courts (user_id, court_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [rows[0].id, courtId]
          );
        }
      }

      // ── Doubles teams ──────────────────────────────────────────────────────
      // Team 1: Chris & Mike
      await client.query(
        `INSERT INTO doubles_teams (team_name, player1_id, player2_id, active) VALUES ('The Martinis', $1, $2, true)`,
        [createdIds['chris.martinez@test.com'], createdIds['mike.thompson@test.com']]
      );
      // Team 2: Lisa & Rachel
      await client.query(
        `INSERT INTO doubles_teams (team_name, player1_id, player2_id, active) VALUES ('Double Trouble', $1, $2, true)`,
        [createdIds['lisa.anderson@test.com'], createdIds['rachel.white@test.com']]
      );

      console.log(`Seeded ${TEST_USERS.length} test accounts`);
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seed error:', err.message);
  } finally {
    client.release();
    await pool.end();
  }
}
