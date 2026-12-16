
const express = require("express");
const db = require("./database");
const requireAuth = require("./auth-middleware");

const router = express.Router();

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
    res.status(500).json({
      success: false,
      message: "Gagal memeriksa akses admin."
    });
  }
}

router.get("/dashboard", requireAuth, requireAdmin, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT
        (SELECT COUNT(*) FROM users) AS total_users,
        (SELECT COUNT(*) FROM video_series) AS total_series,
        (SELECT COUNT(*) FROM withdrawal_requests
         WHERE status = 'pending') AS pending_withdrawals,
        (SELECT COUNT(*) FROM vip_subscriptions
         WHERE expires_at > NOW()) AS active_vip
    `);

    res.json({
      success: true,
      dashboard: result.rows[0]
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Dashboard admin belum tersedia."
    });
  }
});

module.exports = router;
