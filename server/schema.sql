-- Lodestar community server database (Cloudflare D1 / SQLite)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  steamid TEXT UNIQUE NOT NULL,
  code TEXT UNIQUE NOT NULL,          -- short public profile code, also used to follow someone
  name TEXT, avatar TEXT,
  public INTEGER NOT NULL DEFAULT 1,
  banned INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  last_sync INTEGER,
  sync_state TEXT,                    -- JSON: work left in the current sync
  steam_baseline INTEGER NOT NULL DEFAULT 0,
  ra_user TEXT UNIQUE, ra_pending TEXT, ra_code TEXT,
  ra_baseline INTEGER NOT NULL DEFAULT 0,
  total_unlocked INTEGER NOT NULL DEFAULT 0,
  perfect_games INTEGER NOT NULL DEFAULT 0,
  games_started INTEGER NOT NULL DEFAULT 0,
  completion REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS users_unlocked ON users(total_unlocked DESC);
CREATE INDEX IF NOT EXISTS users_perfect ON users(perfect_games DESC, total_unlocked DESC);
CREATE INDEX IF NOT EXISTS users_completion ON users(completion DESC);

CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY,              -- SHA-256 of the token; the token itself is never stored
  user_id INTEGER NOT NULL,
  created INTEGER NOT NULL,
  used INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS games (
  source TEXT NOT NULL, gid TEXT NOT NULL,
  name TEXT, total INTEGER NOT NULL DEFAULT 0, icon TEXT,
  PRIMARY KEY (source, gid)
);

CREATE TABLE IF NOT EXISTS progress (
  user_id INTEGER NOT NULL, source TEXT NOT NULL, gid TEXT NOT NULL,
  unlocked INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
  playtime INTEGER NOT NULL DEFAULT 0,
  last_unlock INTEGER, perfect_at INTEGER,
  PRIMARY KEY (user_id, source, gid)
);
CREATE INDEX IF NOT EXISTS progress_game ON progress(source, gid, unlocked DESC);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL, kind TEXT NOT NULL,   -- 'unlock' or 'perfect'
  source TEXT NOT NULL, gid TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 1, at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_at ON events(at DESC);
CREATE INDEX IF NOT EXISTS events_user ON events(user_id, at DESC);

CREATE TABLE IF NOT EXISTS follows (
  follower INTEGER NOT NULL, followee INTEGER NOT NULL, created INTEGER NOT NULL,
  PRIMARY KEY (follower, followee)
);
CREATE INDEX IF NOT EXISTS follows_followee ON follows(followee);

CREATE TABLE IF NOT EXISTS budget (
  day TEXT PRIMARY KEY, steam INTEGER NOT NULL DEFAULT 0, ra INTEGER NOT NULL DEFAULT 0
);
