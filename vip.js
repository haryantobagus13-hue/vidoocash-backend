
const express = require("express");
const db = require("./database");
const requireAuth = require("./auth-middleware");

const router = express.Router();

const plans = [
  {
    id: "weekly",
    name: "VIP Mingguan",
    price: 7000,
    durationDays: 7
  },
  {
    id: "monthly",
    name: "VIP Bulanan",
    price: 25000,
    durationDays: 30
  },
  {
    id: "yearly",
    name: "VIP Tahunan",
    price: 199000,
    durationDays: 365
  }
];

router.get("/plans", (req, res) => {
  res.json({
    success: true,
    plans
  });
});

router.get("/status", requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT plan, starts_at, expires_at
       FROM vip_subscriptions
       WHERE user_id = $1
       AND expires_at > NOW()
       ORDER BY expires_at DESC
       LIMIT 1`,
      [req.user.id]
    );

    res.json({
      success: true,
      active: result.rows.length > 0,
      subscription: result.rows[0] || null
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal memeriksa status VIP."
    });
  }
});

module.exports = router;
