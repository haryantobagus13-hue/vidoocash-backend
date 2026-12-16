
const express = require("express");
const db = require("./database");
const requireAuth = require("./auth-middleware");

const router = express.Router();

// Melihat status check-in hari ini
router.get("/status", requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT checkin_date, ad_verified
       FROM daily_checkins
       WHERE user_id = $1
       AND checkin_date = CURRENT_DATE`,
      [req.user.id]
    );

    res.json({
      success: true,
      checkedIn: result.rows.length > 0,
      rewardCoins: 20,
      rewardEnabled: false,
      message: "Hadiah menunggu verifikasi kebijakan iklan."
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal memeriksa check-in."
    });
  }
});

// Klaim hadiah sengaja dinonaktifkan sampai SSV dan kebijakan iklan siap.
router.post("/claim", requireAuth, (req, res) => {
  res.status(503).json({
    success: false,
    message: "Hadiah check-in belum diaktifkan."
  });
});

module.exports = router;
