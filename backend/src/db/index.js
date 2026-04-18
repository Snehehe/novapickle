import pg from 'pg';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const { Pool, types } = pg;

// Return DATE columns as plain "YYYY-MM-DD" strings (not JS Date objects)
// so frontend date math like `dateStr + 'T12:00:00'` is always safe.
types.setTypeParser(1082, (val) => val);

const __dirname = dirname(fileURLToPath(import.meta.url));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
  statement_timeout: 30000,
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
});

export async function initDb() {
  const schema = readFileSync(join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(schema);
  // Additive migrations for existing databases
  await pool.query(`
    ALTER TABLE match_slots
      ADD COLUMN IF NOT EXISTS forfeited_user_id UUID REFERENCES users(id) ON DELETE SET NULL
  `);
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS np_score DECIMAL(8,2) NOT NULL DEFAULT 1000
  `);
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS age INTEGER,
      ADD COLUMN IF NOT EXISTS gender VARCHAR(20)
  `);
  await pool.query(`
    ALTER TABLE users ALTER COLUMN phone DROP NOT NULL
  `);
  console.log('Database schema initialized');
}

export async function runSeed() {
  const { seedDb } = await import('./seed.js');
  await seedDb();
}

export default pool;
