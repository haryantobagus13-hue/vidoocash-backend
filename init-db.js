
const db = require("./database");

async function initializeDatabase() {
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id BIGSERIAL PRIMARY KEY,
        name VARCHAR(100),
        email VARCHAR(255) UNIQUE,
        password_hash TEXT,
        role VARCHAR(20) NOT NULL DEFAULT 'user',
        referral_code VARCHAR(20) UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS wallets (
        user_id BIGINT PRIMARY KEY REFERENCES users(id),
        earned_coins BIGINT NOT NULL DEFAULT 0 CHECK (earned_coins >= 0),
        purchased_coins BIGINT NOT NULL DEFAULT 0 CHECK (purchased_coins >= 0),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS coin_transactions (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES users(id),
        coin_type VARCHAR(20) NOT NULL,
        amount BIGINT NOT NULL,
        description TEXT,
        reference_id VARCHAR(150) UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS daily_checkins (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES users(id),
        checkin_date DATE NOT NULL,
        ad_verified BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, checkin_date)
      );

      CREATE TABLE IF NOT EXISTS vip_subscriptions (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES users(id),
        plan VARCHAR(20) NOT NULL,
        starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS withdrawal_requests (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES users(id),
        amount BIGINT NOT NULL CHECK (amount > 0),
        method VARCHAR(20) NOT NULL,
        account_details JSONB NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS referrals (
        id BIGSERIAL PRIMARY KEY,
        inviter_id BIGINT NOT NULL REFERENCES users(id),
        invitee_id BIGINT NOT NULL UNIQUE REFERENCES users(id),
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        reward_coins BIGINT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        qualified_at TIMESTAMPTZ
      );

      CREATE TABLE IF NOT EXISTS video_series (
        id BIGSERIAL PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        thumbnail_url TEXT,
        is_published BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS video_episodes (
        id BIGSERIAL PRIMARY KEY,
        series_id BIGINT NOT NULL REFERENCES video_series(id)
          ON DELETE CASCADE,
        episode_number INTEGER NOT NULL,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        video_url TEXT,
        thumbnail_url TEXT,
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        is_published BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (series_id, episode_number)
      );

      CREATE TABLE IF NOT EXISTS payment_transactions (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT REFERENCES users(id),
        payment_type VARCHAR(30) NOT NULL,
        amount_idr BIGINT NOT NULL CHECK (amount_idr >= 0),
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        provider VARCHAR(50),
        external_reference VARCHAR(150) UNIQUE,
        details JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS ad_revenue (
        id BIGSERIAL PRIMARY KEY,
        ad_network VARCHAR(50) NOT NULL,
        placement VARCHAR(100),
        report_date DATE NOT NULL,
        impressions BIGINT NOT NULL DEFAULT 0,
        estimated_revenue_idr NUMERIC(18,2) NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (ad_network, placement, report_date)
      );

      CREATE INDEX IF NOT EXISTS idx_coin_transactions_user
        ON coin_transactions(user_id, created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_withdrawals_status
        ON withdrawal_requests(status, created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_referrals_inviter
        ON referrals(inviter_id);

      CREATE INDEX IF NOT EXISTS idx_vip_user_expiry
        ON vip_subscriptions(user_id, expires_at);

      CREATE INDEX IF NOT EXISTS idx_video_episodes_series
        ON video_episodes(series_id, episode_number);

      CREATE INDEX IF NOT EXISTS idx_payments_user
        ON payment_transactions(user_id, created_at DESC);
    `);

    await client.query("COMMIT");
    console.log("Database VidooCash berhasil disiapkan.");
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Gagal menyiapkan database:", error);
    throw error;
  } finally {
    client.release();
  }
}

initializeDatabase()
  .then(() => process.exit(0))
  .catch(() => process.exit(1));
