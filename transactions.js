
const express = require("express");
const db = require("./database");
const requireAuth = require("./auth-middleware");

const router = express.Router();

router.get("/", requireAuth, async (req, res) => {
  const limit = Math.min(
    Math.max(parseInt(req.query.limit, 10) || 50, 1),
    100
  );

  const offset = Math.max(
    parseInt(req.query.offset, 10) || 0,
    0
  );

  try {
    const result = await db.query(
      `SELECT
         id,
         coin_type,
         amount,
         description,
         reference_id,
         created_at
       FROM coin_transactions
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT $2 OFFSET $3`,
      [req.user.id, limit, offset]
    );

    res.json({
      success: true,
      transactions: result.rows,
      pagination: {
        limit,
        offset,
        count: result.rows.length
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Riwayat transaksi belum tersedia."
    });
  }
});

module.exports = router;
