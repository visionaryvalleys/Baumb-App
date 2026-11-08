-- Ostin schema for Postgres (Neon). Applied automatically on first connection. Safe to run repeatedly.
CREATE TABLE IF NOT EXISTS users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  password_hash   TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_sign_in_at TIMESTAMPTZ,
  age_confirmed   BOOLEAN NOT NULL DEFAULT FALSE,
  ai_consent_at   TIMESTAMPTZ
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS age_confirmed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_consent_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS music_service TEXT;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions (user_id);

-- Profile, plans, workouts, meals, weigh-ins and the rest of a user's app data, one JSON document.
-- Revision increments on every save so two devices can't silently overwrite each other.
-- Progress photos are not stored here; their bytes live in object storage and this document keeps the key.
CREATE TABLE IF NOT EXISTS user_data (
  user_id    UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  state_json JSONB NOT NULL,
  revision   INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS foods (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  aliases       TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL,
  calories      NUMERIC(7, 1) NOT NULL,
  protein_g     NUMERIC(6, 2) NOT NULL,
  carbs_g       NUMERIC(6, 2) NOT NULL,
  fat_g         NUMERIC(6, 2) NOT NULL,
  fiber_g       NUMERIC(6, 2) NOT NULL,
  servings_json TEXT NOT NULL DEFAULT '[]',
  source        TEXT NOT NULL,
  priority      SMALLINT NOT NULL DEFAULT 1,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS food_keys (
  key_text   TEXT PRIMARY KEY,
  food_id    TEXT REFERENCES foods (id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_keys_food_id ON food_keys (food_id);

-- Public workout counts for the shared board. The journal itself stays in user_data.
CREATE TABLE IF NOT EXISTS board_scores (
  user_id       UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  display_name  TEXT NOT NULL,
  workout_count INT NOT NULL DEFAULT 0,
  workout_days  INT NOT NULL DEFAULT 0,
  eligible      BOOLEAN NOT NULL DEFAULT FALSE,
  g_balance     INT NOT NULL DEFAULT 0,
  week_count    INT NOT NULL DEFAULT 0,
  week_start    DATE,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE board_scores ADD COLUMN IF NOT EXISTS week_count INT NOT NULL DEFAULT 0;
ALTER TABLE board_scores ADD COLUMN IF NOT EXISTS week_start DATE;

CREATE TABLE IF NOT EXISTS board_award (
  id              INT PRIMARY KEY CHECK (id = 1),
  winner_user_id  UUID,
  winner_name     TEXT,
  workout_count   INT NOT NULL DEFAULT 0,
  announced_at    TIMESTAMPTZ
);
INSERT INTO board_award (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Gallery is a follow-based feed. A post is visible to its author and to people who follow that author.
-- Private progress photos stay in user_data. Media bytes live in gallery_media unless object storage is configured.
CREATE TABLE IF NOT EXISTS follows (
  follower_id  UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  following_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);
CREATE INDEX IF NOT EXISTS follows_following_id ON follows (following_id);

CREATE TABLE IF NOT EXISTS gallery_posts (
  id           UUID PRIMARY KEY,
  user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('daily', 'quarter', 'reel')),
  quarter      SMALLINT CHECK (quarter IS NULL OR (quarter BETWEEN 1 AND 4)),
  year         SMALLINT,
  caption      TEXT NOT NULL DEFAULT '',
  object_key   TEXT,
  content_type TEXT,
  duration_sec NUMERIC(5, 1),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gallery_posts_user_created ON gallery_posts (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS gallery_posts_one_quarter
  ON gallery_posts (user_id, year, quarter)
  WHERE kind = 'quarter';

CREATE TABLE IF NOT EXISTS gallery_media (
  post_id      UUID PRIMARY KEY REFERENCES gallery_posts (id) ON DELETE CASCADE,
  content_type TEXT NOT NULL,
  bytes        BYTEA NOT NULL
);

CREATE TABLE IF NOT EXISTS gallery_comments (
  id         UUID PRIMARY KEY,
  post_id    UUID NOT NULL REFERENCES gallery_posts (id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gallery_comments_post_created ON gallery_comments (post_id, created_at);

CREATE TABLE IF NOT EXISTS music_tracks (
  id         UUID PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  artist     TEXT NOT NULL DEFAULT '',
  source     TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  artwork_url TEXT NOT NULL DEFAULT '',
  audio_url   TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS artwork_url TEXT NOT NULL DEFAULT '';
ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS audio_url TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS music_tracks_user_created ON music_tracks (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS music_playlists (
  id         UUID PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS music_playlists_user ON music_playlists (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS music_playlist_tracks (
  playlist_id UUID NOT NULL REFERENCES music_playlists (id) ON DELETE CASCADE,
  track_id    UUID NOT NULL REFERENCES music_tracks (id) ON DELETE CASCADE,
  position    INT NOT NULL DEFAULT 0,
  PRIMARY KEY (playlist_id, track_id)
);

-- One-time password reset. The code and the page link are stored only as hashes.
CREATE TABLE IF NOT EXISTS password_resets (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  email       TEXT NOT NULL,
  otp_hash    TEXT NOT NULL,
  ticket_hash TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  arrived_at  TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  used_at     TIMESTAMPTZ,
  attempts    INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_resets_user ON password_resets (user_id);

-- One row per AI model call: the task, who it was for (null for shared work such as food lookup), which provider and model
-- answered, tokens used and the outcome. No prompt or answer text. The app deletes rows older than 90 days.
CREATE TABLE IF NOT EXISTS ai_requests (
  id            UUID PRIMARY KEY,
  user_id       UUID REFERENCES users (id) ON DELETE CASCADE,
  task          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ok', 'failed')),
  provider      TEXT,
  model         TEXT,
  failed_over   TEXT NOT NULL DEFAULT '',
  input_tokens  INT NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INT NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  total_tokens  INT NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
  latency_ms    INT,
  error         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ai_requests_created ON ai_requests (created_at);
CREATE INDEX IF NOT EXISTS ai_requests_user_task_created ON ai_requests (user_id, task, created_at) WHERE user_id IS NOT NULL;
