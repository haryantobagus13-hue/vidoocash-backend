
const express = require("express");
const db = require("./database");
const requireAuth = require("./auth-middleware");

const router = express.Router();

router.get("/", requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT
        id,
        coin_type,
        amount,
        description,
        created_at
       FROM coin_transactions
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [req.user.id]
    );

    res.json({
      success: true,
      transactions: result.rows
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Riwayat transaksi belum tersedia."
    });
  }
});

module.exports = router;
