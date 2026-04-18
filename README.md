# NovaPickle

Pickleball matchmaking for Loudoun County, Northern Virginia.

**Stack:** React (Vite) · Node.js + Express · PostgreSQL 16 · Twilio SMS · Leaflet.js · Docker

---

## Quick Start

```bash
# 1. Copy and fill in your environment variables
cp .env.example .env
# Edit .env with your Twilio, SMTP, and JWT credentials

# 2. Build and launch all services
docker-compose up --build

# App is live at http://localhost
# API health: http://localhost/api/v1/health
```

---

## Environment Variables

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (auto-set in docker-compose) |
| `JWT_SECRET` | Secret key for signing JWTs |
| `JWT_EXPIRES_IN` | Token expiry (default: `7d`) |
| `SMTP_HOST` | SMTP server host for password reset emails |
| `SMTP_PORT` | SMTP port (587 for TLS, 465 for SSL) |
| `SMTP_USER` | SMTP username / sender email |
| `SMTP_PASS` | SMTP password or app password |
| `TWILIO_ACCOUNT_SID` | Twilio Account SID |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token |
| `TWILIO_PHONE_NUMBER` | Twilio sending phone number (E.164 format) |
| `MASTER_EMAIL` | Email for the seeded admin account |
| `APP_URL` | Public URL of the app (e.g. `https://novapickle.app`) |
| `TZ` | Timezone — must be `America/New_York` |

> **Dev mode:** If Twilio/SMTP credentials are missing, OTPs and emails are logged to stdout instead of being sent.

---

## Architecture

```
novapickle/
├── docker-compose.yml         # Orchestrates db, api, client
├── .env.example
├── backend/
│   ├── Dockerfile             # node:20-alpine
│   ├── package.json
│   └── src/
│       ├── index.js           # Express entry point
│       ├── db/
│       │   ├── schema.sql     # All table definitions
│       │   ├── index.js       # pg Pool + initDb()
│       │   └── seed.js        # Courts + admin account
│       ├── middleware/
│       │   ├── auth.js        # JWT verify, signToken helpers
│       │   ├── admin.js       # requireAdmin middleware
│       │   └── rateLimiter.js # OTP (3/hr), login (10/15min)
│       ├── routes/
│       │   ├── auth.js        # OTP send/verify, signup, login, password reset
│       │   ├── courts.js      # List, submit, user-courts update
│       │   ├── matches.js     # CRUD, confirm, forfeit, claim, score
│       │   ├── users.js       # Profile, search, partner requests, team
│       │   ├── notifications.js
│       │   ├── leaderboard.js
│       │   ├── tournament.js
│       │   └── admin.js       # Pending courts, all matches, user management
│       ├── services/
│       │   ├── twilio.js      # sendSMS(), generateOTP()
│       │   ├── email.js       # Password reset & welcome emails
│       │   ├── matchmaking.js # Daily matching algorithm
│       │   └── tournament.js  # Bracket generation, deadline checks
│       └── cron/
│           └── jobs.js        # All scheduled jobs
└── frontend/
    ├── Dockerfile             # Vite build → nginx:alpine
    ├── nginx.conf             # SPA fallback + /api proxy
    ├── package.json
    ├── vite.config.js
    ├── index.html
    ├── public/
    │   ├── manifest.json      # PWA manifest
    │   ├── sw.js              # Service worker (offline splash)
    │   └── icon.svg
    └── src/
        ├── main.jsx           # React + SW registration
        ├── App.jsx            # Router, protected routes
        ├── index.css          # Global styles, CSS variables
        ├── api/axios.js       # Axios instance + JWT interceptor
        ├── context/AuthContext.jsx
        ├── components/
        │   ├── Logo.jsx
        │   ├── Layout.jsx     # Top bar + bottom nav
        │   ├── ChampionBanner.jsx
        │   ├── CourtMap.jsx   # react-leaflet wrapper
        │   └── NotificationBell.jsx
        └── pages/
            ├── Splash.jsx
            ├── Login.jsx      # Phone OTP + Email tabs
            ├── Signup.jsx     # 4-step flow
            ├── Home.jsx       # Today's match, stats, history
            ├── Match.jsx      # Match detail, confirm/forfeit/score
            ├── Courts.jsx     # Map + court list
            ├── AddCourt.jsx   # GPS capture + photo upload
            ├── Profile.jsx    # Edit profile, courts, partner
            ├── Leaderboard.jsx
            ├── Tournament.jsx # Live bracket
            ├── Notifications.jsx
            ├── Admin.jsx      # Pending courts, matches, users
            └── ResetPassword.jsx
```

---

## Screen Map

| Route | Screen | Auth |
|---|---|---|
| `/` | Splash — logo, login/signup | Public |
| `/signup` | 4-step signup (phone OTP → credentials → profile → courts) | Public |
| `/login` | Login — Phone OTP tab or Email tab | Public |
| `/reset-password` | Password reset (forgot + token link) | Public |
| `/home` | Champion banner, today's match card, stats | Required |
| `/match/:id` | Match detail, confirm/forfeit/claim/score | Required |
| `/courts` | Leaflet map + court list, Add Court FAB | Required |
| `/add-court` | Court submission (GPS + photo) | Required |
| `/profile` | Edit profile, courts, doubles partner | Required |
| `/leaderboard` | Weekly W/L/T standings | Required |
| `/tournament` | Live bracket visualization | Required |
| `/notifications` | In-app notification inbox | Required |
| `/admin` | Admin panel (courts/matches/users) | Admin only |

---

## Cron Schedule (America/New_York)

| Time | Days | Job |
|---|---|---|
| 5:55 AM | Daily | Auto-tie matches with no score from previous day |
| 6:00 AM | Mon–Thu | Run daily matchmaking, create matches, send SMS |
| 1:00 PM | Mon–Thu | Move unconfirmed matches to up_for_grabs, notify players |
| 3:00 PM | Mon–Thu | Expire unclaimed up_for_grabs matches |
| 11:00 PM | Daily | Send score reminder SMS for unscored completed matches |
| 11:00 PM | Thursday | Generate weekend tournament bracket |
| 5:30 PM | Friday | Send Friday tournament match confirmation reminders |
| 12:30 PM | Saturday | Send Saturday tournament match reminders |
| 12:30 PM | Sunday | Send Sunday tournament match reminders |
| Every 30 min | Daily | Check tournament match deadlines, advance bracket |

---

## Database Schema

```
users ─────────────────────────────────────────────────────┐
  id (PK), first_name, last_name, email (unique), phone     │
  (unique), password_hash, player_type, skill_level,         │
  any_court, any_doubles, is_admin, is_banned                │
                                                             │
otp_codes                          password_resets           │
  id, phone, code, expires_at,       id, user_id (FK→users) │
  used                               token, expires_at, used │
                                                             │
courts ─────────────────────────────────────────────────────┤
  id (PK), name, address, lat, lng,                         │
  indoor, num_courts, image_url,                             │
  is_private, added_by_user_id (FK→users), verified         │
                                                             │
user_courts                        pending_courts            │
  user_id (FK), court_id (FK)        id, submitted_by_user_id│
  PK(user_id, court_id)              name, lat, lng, status  │
                                                             │
doubles_teams ──────────────────────────────────────────────┤
  id, team_name, player1_id (FK→users),                     │
  player2_id (FK→users), active                             │
                                                             │
partner_requests                                             │
  id, from_user_id (FK), to_user_id (FK), status            │
                                                             │
tournament_weeks                                             │
  id, week_start, week_end, bracket_json, status            │
                                                             │
matches ─────────────────────────────────────────────────────┤
  id, type (singles|doubles), court_id (FK→courts),         │
  match_date, time_slot, status, is_tournament,              │
  tournament_round, tournament_week_id (FK)                  │
                                                             │
match_slots                        scores                    │
  id, match_id (FK), slot_number,   id, match_id (FK),      │
  user_id (FK), team_id (FK),        submitted_by_user_id,  │
  confirmed, forfeited, claimed_at   score_slot1/2,          │
                                     confirmed_by_loser,     │
                                     disputed                │
                                                             │
notifications                      champion_banner           │
  id, user_id (FK), type,           id, tournament_week_id, │
  message, data, read               display_name, active     │
```

---

## Courts Seeded

1. **Hal & Berni Hanson Regional Park — Court 1**, Sterling VA (39.0068, -77.3986)
2. **Hal & Berni Hanson Regional Park — Court 2**, Sterling VA (39.0070, -77.3984)
3. **Brambleton Regional Park**, Brambleton VA (38.9748, -77.5388)
4. **Potomac Green Neighborhood Park**, Ashburn VA (39.0437, -77.4875)

---

## Development (without Docker)

```bash
# Start PostgreSQL locally, then:

# Backend
cd backend
npm install
cp ../.env.example .env  # fill in values
DATABASE_URL=postgresql://user:pass@localhost:5432/novapickle node src/index.js

# Frontend (in another terminal)
cd frontend
npm install
npm run dev  # → http://localhost:5173
```

---

## Color Scheme

| Name | Hex |
|---|---|
| White | `#FFFFFF` |
| Pickleball Yellow | `#F5E642` |
| Pickleball Green | `#4CAF50` |

---

## PWA

- `public/manifest.json` — name, theme color `#F5E642`, display standalone
- `public/sw.js` — caches offline splash, serves from cache on network failure
- Register service worker in `src/main.jsx`

---

## Security Notes

- Passwords hashed with bcrypt (12 rounds)
- JWT HS256, 7-day expiry, stored in localStorage
- OTP rate limited: max 3 per phone per hour (DB + express-rate-limit)
- Login rate limited: max 10 attempts per IP per 15 min
- One account per phone number enforced at DB level (UNIQUE constraint)
- Phone number is immutable after signup
- Admin routes protected by `requireAdmin` middleware (is_admin flag)
- Zod validation on all API request bodies
- Private courts only visible to the owner (or admin)
