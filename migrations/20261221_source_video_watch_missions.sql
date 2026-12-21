-- VidooCash Final: source-video watch mission migration
-- Apply manually to the Neon database after reviewing/backup.
-- This migration is additive; it does not drop or rewrite legacy mission data.

CREATE TABLE IF NOT EXISTS video_mission_episode_progress (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mission_date DATE NOT NULL,
  series_id BIGINT NOT NULL REFERENCES video_series(id) ON DELETE CASCADE,
  episode_id BIGINT NOT NULL REFERENCES video_episodes(id) ON DELETE CASCADE,
  watched_seconds INTEGER NOT NULL DEFAULT 0 CHECK (watched_seconds >= 0),
  last_position_seconds NUMERIC(12,3),
  last_heartbeat_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, mission_date, episode_id)
);

CREATE INDEX IF NOT EXISTS video_mission_episode_progress_source_idx
  ON video_mission_episode_progress(user_id, mission_date, series_id);

CREATE TABLE IF NOT EXISTS video_mission_source_claims (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mission_date DATE NOT NULL,
  series_id BIGINT NOT NULL REFERENCES video_series(id) ON DELETE CASCADE,
  claim_number SMALLINT NOT NULL CHECK (claim_number BETWEEN 1 AND 3),
  reward_coins INTEGER NOT NULL CHECK (reward_coins IN (10, 20, 30)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, mission_date, series_id),
  UNIQUE (user_id, mission_date, claim_number)
);

CREATE INDEX IF NOT EXISTS video_mission_source_claims_user_date_idx
  ON video_mission_source_claims(user_id, mission_date);

-- Expected reward mapping: claim_number 1 => 10 coins,
-- claim_number 2 => 20 coins, claim_number 3 => 30 coins.
-- The Worker enforces this mapping and verifies every published episode
-- belonging to the source series has completed playback progress.
