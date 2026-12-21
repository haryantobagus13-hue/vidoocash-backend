-- VidooCash Final referral schema for the current Neon database.
-- Current users.id is UUID. Do not run the legacy BIGINT referral schema.
-- This script creates the referral table only when it does not already exist.
-- It intentionally does not alter existing user balances or referral history.

DO $$
DECLARE
  users_id_type TEXT;
BEGIN
  SELECT data_type
    INTO users_id_type
  FROM information_schema.columns
  WHERE table_schema = current_schema()
    AND table_name = 'users'
    AND column_name = 'id';

  IF users_id_type IS DISTINCT FROM 'uuid' THEN
    RAISE EXCEPTION
      'VidooCash schema check failed: users.id must be UUID, found %',
      COALESCE(users_id_type, 'missing');
  END IF;
END $$;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS referral_code VARCHAR(20);

CREATE UNIQUE INDEX IF NOT EXISTS users_referral_code_unique
  ON users(referral_code)
  WHERE referral_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS referrals (
  id BIGSERIAL PRIMARY KEY,
  inviter_id UUID NOT NULL REFERENCES users(id),
  invitee_id UUID NOT NULL UNIQUE REFERENCES users(id),
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  reward_coins BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  qualified_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_referrals_inviter
  ON referrals(inviter_id);

DO $$
DECLARE
  inviter_type TEXT;
  invitee_type TEXT;
BEGIN
  SELECT data_type INTO inviter_type
  FROM information_schema.columns
  WHERE table_schema = current_schema()
    AND table_name = 'referrals'
    AND column_name = 'inviter_id';

  SELECT data_type INTO invitee_type
  FROM information_schema.columns
  WHERE table_schema = current_schema()
    AND table_name = 'referrals'
    AND column_name = 'invitee_id';

  IF inviter_type IS DISTINCT FROM 'uuid'
     OR invitee_type IS DISTINCT FROM 'uuid' THEN
    RAISE EXCEPTION
      'VidooCash referral schema mismatch: referrals.inviter_id and invitee_id must both be UUID (found %, %). Stop and review legacy data before migrating.',
      COALESCE(inviter_type, 'missing'),
      COALESCE(invitee_type, 'missing');
  END IF;
END $$;
