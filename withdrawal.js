
const express = require("express");
const db = require("./database");
const requireAuth = require("./auth-middleware");

const router = express.Router();

// Melihat riwayat permintaan penarikan
router.get("/", requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, amount, method, status, created_at
       FROM withdrawal_requests
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [req.user.id]
    );

    res.json({
      success: true,
      withdrawals: result.rows
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mengambil riwayat penarikan."
    });
  }
});

// Membuat permintaan penarikan untuk ditinjau admin
router.post("/", requireAuth, async (req, res) => {
  const { amount, method, accountDetails } = req.body;

  const validMethods = ["OVO", "BANK"];

  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    !validMethods.includes(method) ||
    !accountDetails ||
    typeof accountDetails !== "object" ||
    Array.isArray(accountDetails)
  ) {
    return res.status(400).json({
      success: false,
      message: "Data penarikan tidak valid."
    });
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const wallet = await client.query(
      `SELECT earned_coins
       FROM wallets
       WHERE user_id = $1
       FOR UPDATE`,
      [req.user.id]
    );

    if (!wallet.rows.length || wallet.rows[0].earned_coins < amount) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        success: false,
        message: "Saldo koin hadiah tidak mencukupi."
      });
    }

    const result = await client.query(
      `INSERT INTO withdrawal_requests
       (user_id, amount, method, account_details)
       VALUES ($1, $2, $3, $4)
       RETURNING id, amount, method, status, created_at`,
      [
        req.user.id,
        amount,
        method,
        JSON.stringify(accountDetails)
      ]
    );

    await client.query("COMMIT");

    res.status(201).json({
      success: true,
      message: "Permintaan penarikan menunggu pemeriksaan admin.",
      withdrawal: result.rows[0]
    });
  } catch (error) {
    await client.query("ROLLBACK");
    res.status(500).json({
      success: false,
      message: "Permintaan penarikan gagal."
    });
  } finally {
    client.release();
  }
});

module.exports = router;
