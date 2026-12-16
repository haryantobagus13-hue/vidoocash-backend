
const express = require("express");
const db = require("./database");
const requireAuth = require("./auth-middleware");

const router = express.Router();

router.get("/profile", requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT
        u.id,
        u.name,
        u.email,
        COALESCE(w.earned_coins, 0) AS earned_coins,
        COALESCE(w.purchased_coins, 0) AS purchased_coins,
        EXISTS (
          SELECT 1
          FROM vip_subscriptions v
          WHERE v.user_id = u.id
          AND v.expires_at > NOW()
        ) AS vip_active
      FROM users u
      LEFT JOIN wallets w ON w.user_id = u.id
      WHERE u.id = $1`,
      [req.user.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: "Pengguna tidak ditemukan."
      });
    }

    res.json({
      success: true,
      profile: result.rows[0]
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mengambil profil."
    });
  }
});

module.exports = router;
