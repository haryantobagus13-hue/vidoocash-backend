
const express = require("express");
const db = require("./database");
const requireAuth = require("./auth-middleware");

const router = express.Router();

// Memeriksa hak akses admin dari database
async function requireAdmin(req, res, next) {
  try {
    const result = await db.query(
      "SELECT role FROM users WHERE id = $1",
      [req.user.id]
    );

    if (!result.rows.length || result.rows[0].role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Akses khusus admin."
      });
    }

    next();
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Gagal memeriksa akses admin."
    });
  }
}

// Pagination untuk daftar data admin
function getPaging(req) {
  const limit = Math.min(
    Math.max(parseInt(req.query.limit, 10) || 50, 1),
    100
  );

  const offset = Math.max(
    parseInt(req.query.offset, 10) || 0,
    0
  );

  return { limit, offset };
}

// Semua endpoint di bawah wajib login sebagai admin
router.use(requireAuth, requireAdmin);

// Ringkasan dashboard
router.get("/dashboard", async (req, res) => {
  try {
    const result = await db.query(`
      SELECT
        (SELECT COUNT(*) FROM users) AS total_users,

        (SELECT COUNT(*) FROM video_series)
          AS total_series,

        (SELECT COUNT(*) FROM video_episodes)
          AS total_episodes,

        (SELECT COUNT(*) FROM withdrawal_requests
         WHERE status = 'pending')
          AS pending_withdrawals,

        (SELECT COUNT(*) FROM vip_subscriptions
         WHERE expires_at > NOW())
          AS active_vip,

        (SELECT COUNT(*) FROM referrals)
          AS total_referrals,

        (SELECT COUNT(*) FROM referrals
         WHERE status = 'pending')
          AS pending_referrals,

        (SELECT COALESCE(SUM(amount_idr), 0)
         FROM payment_transactions
         WHERE status = 'completed')
          AS completed_payment_revenue,

        (SELECT COALESCE(SUM(estimated_revenue_idr), 0)
         FROM ad_revenue)
          AS estimated_ad_revenue,

        (SELECT COUNT(*) FROM payment_transactions
         WHERE status = 'pending')
          AS pending_payments
    `);

    res.json({
      success: true,
      dashboard: result.rows[0]
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mengambil dashboard admin."
    });
  }
});

// Melihat semua pengguna dan saldo
router.get("/users", async (req, res) => {
  try {
    const { limit, offset } = getPaging(req);

    const result = await db.query(
      `SELECT
         u.id, u.name, u.email, u.role, u.created_at,
         COALESCE(w.earned_coins, 0) AS earned_coins,
         COALESCE(w.purchased_coins, 0) AS purchased_coins
       FROM users u
       LEFT JOIN wallets w ON w.user_id = u.id
       ORDER BY u.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({
      success: true,
      users: result.rows,
      limit,
      offset
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mengambil data pengguna."
    });
  }
});

// Semua transaksi koin seluruh pengguna
router.get("/transactions", async (req, res) => {
  try {
    const { limit, offset } = getPaging(req);

    const result = await db.query(
      `SELECT
         t.id, t.user_id, u.name, u.email,
         t.coin_type, t.amount, t.description,
         t.reference_id, t.created_at
       FROM coin_transactions t
       JOIN users u ON u.id = t.user_id
       ORDER BY t.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({
      success: true,
      transactions: result.rows,
      limit,
      offset
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mengambil transaksi koin."
    });
  }
});

// Semua permintaan penarikan
router.get("/withdrawals", async (req, res) => {
  try {
    const { limit, offset } = getPaging(req);

    const result = await db.query(
      `SELECT
         w.id, w.user_id, u.name, u.email,
         w.amount, w.method, w.account_details,
         w.status, w.created_at
       FROM withdrawal_requests w
       JOIN users u ON u.id = w.user_id
       ORDER BY w.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({
      success: true,
      withdrawals: result.rows,
      limit,
      offset
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mengambil data penarikan."
    });
  }
});

// Semua pembayaran VIP dan top-up
router.get("/payments", async (req, res) => {
  try {
    const { limit, offset } = getPaging(req);

    const result = await db.query(
      `SELECT
         p.id, p.user_id, u.name, u.email,
         p.payment_type, p.amount_idr,
         p.status, p.provider,
         p.external_reference, p.created_at
       FROM payment_transactions p
       LEFT JOIN users u ON u.id = p.user_id
       ORDER BY p.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({
      success: true,
      payments: result.rows,
      limit,
      offset
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mengambil pembayaran."
    });
  }
});

// Pendapatan iklan
router.get("/ad-revenue", async (req, res) => {
  try {
    const { limit, offset } = getPaging(req);

    const result = await db.query(
      `SELECT
         id, ad_network, placement,
         report_date, impressions,
         estimated_revenue_idr, created_at
       FROM ad_revenue
       ORDER BY report_date DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({
      success: true,
      adRevenue: result.rows,
      limit,
      offset
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mengambil pendapatan iklan."
    });
  }
});

// Semua aktivitas referral
router.get("/referrals", async (req, res) => {
  try {
    const { limit, offset } = getPaging(req);

    const result = await db.query(
      `SELECT
         r.id, r.inviter_id,
         inviter.name AS inviter_name,
         r.invitee_id,
         invitee.name AS invitee_name,
         r.status, r.reward_coins,
         r.created_at, r.qualified_at
       FROM referrals r
       JOIN users inviter ON inviter.id = r.inviter_id
       JOIN users invitee ON invitee.id = r.invitee_id
       ORDER BY r.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({
      success: true,
      referrals: result.rows,
      limit,
      offset
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mengambil data referral."
    });
  }
});

module.exports = router;
