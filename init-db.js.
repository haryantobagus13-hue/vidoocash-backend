
const db = require("./database");

async function initializeDatabase() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(100),
      email VARCHAR(255) UNIQUE,
      password_hash TEXT,
      role VARCHAR(20) NOT NULL DEFAULT 'user',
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
  `);

  console.log("Database VidooCash berhasil disiapkan.");
}

initializeDatabase()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Gagal menyiapkan database:", error);
    process.exit(1);
  });
