
ALTER TABLE users
ADD COLUMN IF NOT EXISTS referral_code VARCHAR(20);

CREATE UNIQUE INDEX IF NOT EXISTS
users_referral_code_unique
ON users(referral_code)
WHERE referral_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS referrals (
  id BIGSERIAL PRIMARY KEY,
  inviter_id BIGINT NOT NULL REFERENCES users(id),
  invitee_id BIGINT NOT NULL UNIQUE REFERENCES users(id),
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  reward_coins BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  qualified_at TIMESTAMPTZ
);
