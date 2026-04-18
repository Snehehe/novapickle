-- NovaPickle Database Schema

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(20) UNIQUE,
  player_type VARCHAR(20) NOT NULL DEFAULT 'singles' CHECK (player_type IN ('singles', 'doubles', 'both')),
  skill_level VARCHAR(20) NOT NULL DEFAULT 'beginner' CHECK (skill_level IN ('beginner', 'intermediate', 'advanced', 'pro')),
  any_court BOOLEAN NOT NULL DEFAULT false,
  any_doubles BOOLEAN NOT NULL DEFAULT false,
  is_admin BOOLEAN NOT NULL DEFAULT false,
  is_banned BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- OTP Codes
CREATE TABLE IF NOT EXISTS otp_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone VARCHAR(20) NOT NULL,
  code VARCHAR(6) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_otp_phone_created ON otp_codes(phone, created_at);

-- Password Resets
CREATE TABLE IF NOT EXISTS password_resets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token VARCHAR(255) UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Courts
CREATE TABLE IF NOT EXISTS courts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  address VARCHAR(500),
  lat DECIMAL(10, 7) NOT NULL,
  lng DECIMAL(10, 7) NOT NULL,
  indoor BOOLEAN NOT NULL DEFAULT false,
  num_courts INTEGER NOT NULL DEFAULT 1,
  image_url VARCHAR(500),
  is_private BOOLEAN NOT NULL DEFAULT false,
  added_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  verified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- User Courts (preferred courts)
CREATE TABLE IF NOT EXISTS user_courts (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  court_id UUID NOT NULL REFERENCES courts(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, court_id)
);

-- Pending Courts (user-submitted)
CREATE TABLE IF NOT EXISTS pending_courts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submitted_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  address VARCHAR(500),
  lat DECIMAL(10, 7),
  lng DECIMAL(10, 7),
  image_url VARCHAR(500),
  is_private BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Doubles Teams
CREATE TABLE IF NOT EXISTS doubles_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_name VARCHAR(255) NOT NULL,
  player1_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  player2_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT different_players CHECK (player1_id != player2_id)
);
CREATE INDEX IF NOT EXISTS idx_doubles_teams_players ON doubles_teams(player1_id, player2_id) WHERE active = true;

-- Partner Requests
CREATE TABLE IF NOT EXISTS partner_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT different_users CHECK (from_user_id != to_user_id)
);

-- Tournament Weeks
CREATE TABLE IF NOT EXISTS tournament_weeks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start DATE NOT NULL,
  week_end DATE NOT NULL,
  bracket_json JSONB,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Matches
CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type VARCHAR(10) NOT NULL CHECK (type IN ('singles', 'doubles')),
  court_id UUID NOT NULL REFERENCES courts(id),
  match_date DATE NOT NULL,
  time_slot TIME,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'up_for_grabs', 'claimed', 'expired', 'completed')),
  is_tournament BOOLEAN NOT NULL DEFAULT false,
  tournament_round INTEGER,
  tournament_week_id UUID REFERENCES tournament_weeks(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_matches_date ON matches(match_date);
CREATE INDEX IF NOT EXISTS idx_matches_tournament ON matches(tournament_week_id) WHERE is_tournament = true;

-- Match Slots (2 per match: slot_number 1 or 2)
CREATE TABLE IF NOT EXISTS match_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  slot_number INTEGER NOT NULL CHECK (slot_number IN (1, 2)),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  team_id UUID REFERENCES doubles_teams(id) ON DELETE SET NULL,
  confirmed BOOLEAN NOT NULL DEFAULT false,
  forfeited BOOLEAN NOT NULL DEFAULT false,
  forfeited_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  confirmed_at TIMESTAMPTZ,
  claimed_at TIMESTAMPTZ,
  UNIQUE(match_id, slot_number)
);
CREATE INDEX IF NOT EXISTS idx_match_slots_user ON match_slots(user_id);
CREATE INDEX IF NOT EXISTS idx_match_slots_team ON match_slots(team_id);

-- Scores
CREATE TABLE IF NOT EXISTS scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  submitted_by_user_id UUID NOT NULL REFERENCES users(id),
  score_slot1 INTEGER NOT NULL,
  score_slot2 INTEGER NOT NULL,
  confirmed_by_loser BOOLEAN NOT NULL DEFAULT false,
  disputed BOOLEAN NOT NULL DEFAULT false,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  UNIQUE(match_id)
);

-- Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(50) NOT NULL,
  message TEXT NOT NULL,
  data JSONB,
  read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read, created_at DESC);

-- NPScore History (Elo-style rating per player)
CREATE TABLE IF NOT EXISTS np_score_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  score_before DECIMAL(8,2) NOT NULL,
  score_after DECIMAL(8,2) NOT NULL,
  change DECIMAL(8,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_np_score_history_user ON np_score_history(user_id, created_at DESC);

-- App Settings (feature flags)
CREATE TABLE IF NOT EXISTS app_settings (
  key VARCHAR(100) PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO app_settings (key, value) VALUES ('np_score_enabled', 'false') ON CONFLICT (key) DO NOTHING;

-- Champion Banner
CREATE TABLE IF NOT EXISTS champion_banner (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_week_id UUID NOT NULL REFERENCES tournament_weeks(id),
  display_name VARCHAR(255) NOT NULL,
  user_id UUID REFERENCES users(id),
  team_id UUID REFERENCES doubles_teams(id),
  active BOOLEAN NOT NULL DEFAULT true,
  crowned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
