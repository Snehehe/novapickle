import './env.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { initDb, runSeed } from './db/index.js';
import authRoutes from './routes/auth.js';
import courtRoutes from './routes/courts.js';
import matchRoutes from './routes/matches.js';
import userRoutes from './routes/users.js';
import notificationRoutes from './routes/notifications.js';
import leaderboardRoutes from './routes/leaderboard.js';
import tournamentRoutes from './routes/tournament.js';
import adminRoutes from './routes/admin.js';
import { startCronJobs } from './cron/jobs.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── Startup validation ───────────────────────────────────────────────────────
const { JWT_SECRET, APP_URL } = process.env;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('FATAL: JWT_SECRET must be set and at least 32 characters');
  process.exit(1);
}
if (!APP_URL) {
  console.error('FATAL: APP_URL must be set (e.g. https://novapickle.app)');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 3001;

app.use(helmet());
app.use(cookieParser());

const ALLOWED_ORIGINS = new Set([
  APP_URL,
  'capacitor://localhost',
  'http://localhost',
  'https://localhost',
]);

app.use(cors({
  origin: (origin, cb) => cb(null, !origin || ALLOWED_ORIGINS.has(origin)),
  credentials: true,
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Serve uploaded files — force download to prevent any script execution
app.use('/uploads', (req, res, next) => {
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
}, express.static(join(__dirname, '..', 'uploads')));

// API routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/courts', courtRoutes);
app.use('/api/v1/matches', matchRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/leaderboard', leaderboardRoutes);
app.use('/api/v1/tournament', tournamentRoutes);
app.use('/api/v1/admin', adminRoutes);

app.get('/api/v1/health', (_req, res) => res.json({ status: 'ok', ts: new Date().toISOString() }));

// Global error handler — never leak stack traces in production
app.use((err, _req, res, _next) => {
  console.error(err);
  const status = err.status || 500;
  const message = process.env.NODE_ENV === 'production' && status === 500
    ? 'Internal server error'
    : err.message || 'Internal server error';
  res.status(status).json({ error: message });
});

async function start() {
  try {
    await initDb();
    await runSeed();
    app.listen(PORT, () => console.log(`NovaPickle API running on port ${PORT}`));
    startCronJobs();
  } catch (err) {
    console.error('Failed to start:', err);
    process.exit(1);
  }
}

start();
