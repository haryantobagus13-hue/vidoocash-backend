
const express = require("express");
const db = require("./database");
const requireAuth = require("./auth-middleware");

const router = express.Router();

router.get("/", requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT
        earned_coins,
        purchased_coins
       FROM wallets
       WHERE user_id = $1`,
      [req.user.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: "Dompet pengguna tidak ditemukan."
      });
    }

    res.json({
      success: true,
      wallet: result.rows[0]
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mengambil saldo."
    });
  }
});

module.exports = router;
