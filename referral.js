
const express = require("express");
const db = require("./database");
const requireAuth = require("./auth-middleware");

const router = express.Router();

// Melihat kode referral sendiri
router.get("/my-code", requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT referral_code
       FROM users
       WHERE id = $1`,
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
      referralCode: result.rows[0].referral_code
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mengambil kode referral."
    });
  }
});

// Memasukkan kode referral teman
router.post("/apply", requireAuth, async (req, res) => {
  const code = String(req.body?.code || "")
    .trim()
    .toUpperCase();

  if (!code || code.length > 20) {
    return res.status(400).json({
      success: false,
      message: "Kode referral tidak valid."
    });
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const invitee = await client.query(
      `SELECT id
       FROM users
       WHERE id = $1
       FOR UPDATE`,
      [req.user.id]
    );

    if (!invitee.rows.length) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Pengguna tidak ditemukan."
      });
    }

    const inviter = await client.query(
      `SELECT id
       FROM users
       WHERE referral_code = $1`,
      [code]
    );

    if (!inviter.rows.length) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Kode referral tidak ditemukan."
      });
    }

    if (String(inviter.rows[0].id) === String(req.user.id)) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        success: false,
        message: "Tidak boleh menggunakan kode sendiri."
      });
    }

    const existing = await client.query(
      `SELECT id
       FROM referrals
       WHERE invitee_id = $1`,
      [req.user.id]
    );

    if (existing.rows.length) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        success: false,
        message: "Kode referral sudah pernah digunakan."
      });
    }

    await client.query(
      `INSERT INTO referrals
       (inviter_id, invitee_id, status, reward_coins)
       VALUES ($1, $2, 'pending', 0)`,
      [inviter.rows[0].id, req.user.id]
    );

    await client.query("COMMIT");

    return res.status(201).json({
      success: true,
      message: "Kode referral berhasil digunakan. Hadiah menunggu verifikasi persyaratan."
    });
  } catch (error) {
    await client.query("ROLLBACK");

    return res.status(500).json({
      success: false,
      message: "Referral gagal diproses."
    });
  } finally {
    client.release();
  }
});

module.exports = router;
