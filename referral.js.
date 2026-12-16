
const express = require("express");
const crypto = require("crypto");
const db = require("./database");
const requireAuth = require("./auth-middleware");

const router = express.Router();

function createReferralCode() {
  return crypto.randomBytes(5).toString("hex").toUpperCase();
}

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
      message: "Struktur referral belum tersedia."
    });
  }
});

// Memasukkan kode referral teman
router.post("/apply", requireAuth, async (req, res) => {
  const code = String(req.body.code || "")
    .trim()
    .toUpperCase();

  if (!code) {
    return res.status(400).json({
      success: false,
      message: "Kode referral wajib diisi."
    });
  }

  try {
    const result = await db.query(
      `SELECT id FROM users
       WHERE referral_code = $1`,
      [code]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: "Kode referral tidak ditemukan."
      });
    }

    if (String(result.rows[0].id) === String(req.user.id)) {
      return res.status(400).json({
        success: false,
        message: "Tidak boleh menggunakan kode sendiri."
      });
    }

    return res.status(501).json({
      success: false,
      message: "Pendaftaran referral menunggu struktur database dan validasi keamanan."
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Referral belum dapat diproses."
    });
  }
});

module.exports = router;
