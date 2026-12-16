
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const db = require("./database");

const router = express.Router();

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function createReferralCode() {
  return "VD" + crypto.randomBytes(5).toString("hex").toUpperCase();
}

// Pendaftaran pengguna
router.post("/register", async (req, res) => {
  const { name, email, password } = req.body || {};

  if (
    typeof name !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string" ||
    name.trim().length < 2 ||
    name.trim().length > 80 ||
    !validEmail(email.trim()) ||
    password.length < 8 ||
    password.length > 128
  ) {
    return res.status(400).json({
      success: false,
      message: "Periksa nama, email, dan password. Password minimal 8 karakter."
    });
  }

  if (!process.env.JWT_SECRET) {
    return res.status(503).json({
      success: false,
      message: "Konfigurasi keamanan server belum lengkap."
    });
  }

  let client;

  try {
    client = await db.connect();
    await client.query("BEGIN");

    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);

    let result;

    // Coba membuat kode referral unik
    for (let attempt = 0; attempt < 5; attempt++) {
      const referralCode = createReferralCode();

      try {
        result = await client.query(
          `INSERT INTO users
           (name, email, password_hash, referral_code)
           VALUES ($1, $2, $3, $4)
           RETURNING id, name, email, referral_code`,
          [name.trim(), normalizedEmail, passwordHash, referralCode]
        );
        break;
      } catch (error) {
        const isReferralCollision =
          error.code === "23505" &&
          String(error.constraint || "").includes("referral_code");

        if (isReferralCollision && attempt < 4) {
          continue;
        }

        throw error;
      }
    }

    if (!result) {
      throw new Error("Gagal membuat kode referral.");
    }

    const user = result.rows[0];

    await client.query(
      "INSERT INTO wallets (user_id) VALUES ($1)",
      [user.id]
    );

    const token = jwt.sign(
      { userId: user.id },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    await client.query("COMMIT");

    return res.status(201).json({
      success: true,
      message: "Pendaftaran berhasil.",
      token,
      user
    });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (_) {}
    }

    return res.status(error.code === "23505" ? 409 : 500).json({
      success: false,
      message: error.code === "23505"
        ? "Email sudah terdaftar."
        : "Pendaftaran gagal."
    });
  } finally {
    if (client) client.release();
  }
});

// Login pengguna
router.post("/login", async (req, res) => {
  const { email, password } = req.body || {};

  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !validEmail(email.trim()) ||
    password.length < 1 ||
    password.length > 128
  ) {
    return res.status(400).json({
      success: false,
      message: "Email atau password tidak valid."
    });
  }

  if (!process.env.JWT_SECRET) {
    return res.status(503).json({
      success: false,
      message: "Konfigurasi keamanan server belum lengkap."
    });
  }

  try {
    const result = await db.query(
      `SELECT id, name, email, password_hash
       FROM users
       WHERE email = $1`,
      [email.trim().toLowerCase()]
    );

    if (!result.rows.length) {
      return res.status(401).json({
        success: false,
        message: "Email atau password salah."
      });
    }

    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);

    if (!valid) {
      return res.status(401).json({
        success: false,
        message: "Email atau password salah."
      });
    }

    const token = jwt.sign(
      { userId: user.id },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    return res.json({
      success: true,
      message: "Login berhasil.",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email
      }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Login gagal."
    });
  }
});

module.exports = router;
