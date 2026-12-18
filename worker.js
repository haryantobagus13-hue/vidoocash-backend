
import { Client } from "pg";
import bcrypt from "bcryptjs";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json"
    }
  });
}

// Membuat kode Base64 URL-safe
function base64url(data) {
  let binary = "";
  for (const byte of data) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

// Membuat JWT menggunakan Web Crypto
async function createToken(userId, secret) {
  const now = Math.floor(Date.now() / 1000);

  const header = {
    alg: "HS256",
    typ: "JWT"
  };

  const payload = {
    userId,
    iat: now,
    exp: now + 3600
  };

  const encoder = new TextEncoder();

  const unsigned =
    base64url(encoder.encode(JSON.stringify(header))) +
    "." +
    base64url(encoder.encode(JSON.stringify(payload)));

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(unsigned)
  );

  return unsigned + "." + base64url(new Uint8Array(signature));
}

// Membuat kode referral acak
function createReferralCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(5));

  const random = Array.from(bytes)
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");

  return "VD" + random.toUpperCase();
}

// Validasi email
function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Membuat koneksi database
function createClient(env) {
  return new Client({
    connectionString: env.HYPERDRIVE.connectionString
  });
}

async function verifyToken(token, secret) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const encoder = new TextEncoder();

    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const signature = Uint8Array.from(
      atob(parts[2].replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - parts[2].length % 4) % 4)),
      c => c.charCodeAt(0)
    );

    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      signature,
      encoder.encode(parts[0] + "." + parts[1])
    );

    if (!valid) return null;

    const payload = JSON.parse(
      atob(parts[1].replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - parts[1].length % 4) % 4))
    );

    if (!payload.userId || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    if (url.pathname === "/") {
      return json({
        app: "VidooCash",
        status: "online"
      });
    }

    if (url.pathname === "/api/health") {
      return json({
        success: true,
        backend: "Cloudflare Workers",
        databaseConfigured: Boolean(env.HYPERDRIVE)
      });
    }

    // Tes koneksi database
    if (url.pathname === "/api/test-db") {
      const client = createClient(env);

      try {
        await client.connect();

        const result = await client.query(
          "SELECT NOW() AS database_time"
        );

        return json({
          success: true,
          message: "Koneksi Neon berhasil!",
          databaseTime: result.rows[0].database_time
        });
      } catch (error) {
        console.error("Database error:", error.message);

        return json({
          success: false,
          message: "Koneksi database gagal."
        }, 500);
      } finally {
        await client.end().catch(() => {});
      }
    }

    // Pemeriksaan tabel khusus admin
    if (url.pathname === "/api/check-tables") {
      if (
        !env.ADMIN_SECRET ||
        request.headers.get("Authorization") !==
        `Bearer ${env.ADMIN_SECRET}`
      ) {
        return json({
          success: false,
          message: "Akses ditolak."
        }, 401);
      }

      const client = createClient(env);

      try {
        await client.connect();

        const result = await client.query(`
          SELECT table_name
          FROM information_schema.tables
          WHERE table_schema = 'public'
          AND table_type = 'BASE TABLE'
          ORDER BY table_name
        `);

        return json({
          success: true,
          totalTables: result.rows.length,
          tables: result.rows.map(row => row.table_name)
        });
      } catch (error) {
        console.error("Table check error:", error.message);

        return json({
          success: false,
          message: "Pemeriksaan database gagal."
        }, 500);
      } finally {
        await client.end().catch(() => {});
      }
    }

    // REGISTRASI
if (
  url.pathname === "/api/auth/register" &&
  request.method === "POST"
) {
  if (!env.JWT_SECRET) {
    return json({
      success: false,
      message: "Konfigurasi keamanan belum tersedia."
    }, 503);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({
      success: false,
      message: "Format permintaan tidak valid."
    }, 400);
  }

  const { name, email, password } = body || {};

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
    return json({
      success: false,
      message: "Periksa nama, email, dan password. Password minimal 8 karakter."
    }, 400);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 12);
  const client = createClient(env);

  try {
    await client.connect();
    await client.query("BEGIN");

    let result;

    for (let attempt = 0; attempt < 5; attempt++) {
      const referralCode = createReferralCode();

      try {
        result = await client.query(
          `INSERT INTO users
           (name, email, password_hash, referral_code)
           VALUES ($1, $2, $3, $4)
           RETURNING id, name, email, referral_code`,
          [
            name.trim(),
            normalizedEmail,
            passwordHash,
            referralCode
          ]
        );

        break;
      } catch (error) {
        const collision =
          error.code === "23505" &&
          String(error.constraint || "").includes("referral_code");

        if (collision && attempt < 4) {
          continue;
        }

        throw error;
      }
    }

    if (!result) {
      throw new Error("Gagal membuat kode referral.");
    }

    const user = result.rows[0];

    // Buat wallet dengan bonus pendaftaran 500 koin
    await client.query(
      `INSERT INTO wallets
       (user_id, coins, earned_coins, purchased_coins)
       VALUES ($1, 500, 500, 0)`,
      [user.id]
    );

    // Catat bonus pendaftaran ke riwayat transaksi
    await client.query(
      `INSERT INTO coin_transactions
       (user_id, coin_type, amount, description, reference_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        user.id,
        "registration_bonus",
        500,
        "Bonus pendaftaran VidooCash",
        `registration:${user.id}`
      ]
    );

    const token = await createToken(
      user.id,
      env.JWT_SECRET
    );

    await client.query("COMMIT");

    return json({
      success: true,
      message: "Pendaftaran berhasil. Kamu mendapatkan bonus 500 koin.",
      bonusCoins: 500,
      token,
      user
    }, 201);

  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});

    console.error("Registration error:", error.message);

    if (
      error.code === "23505" &&
      String(error.constraint || "").toLowerCase().includes("email")
    ) {
      return json({
        success: false,
        message: "Email sudah terdaftar."
      }, 409);
    }

    return json({
      success: false,
      message: "Pendaftaran gagal."
    }, 500);

  } finally {
    await client.end().catch(() => {});
  }
}
    if (
      url.pathname === "/api/auth/register" &&
      request.method === "POST"
    ) {
      if (!env.JWT_SECRET) {
        return json({
          success: false,
          message: "Konfigurasi keamanan belum tersedia."
        }, 503);
      }

      let body;

      try {
        body = await request.json();
      } catch {
        return json({
          success: false,
          message: "Format permintaan tidak valid."
        }, 400);
      }

      const { name, email, password } = body || {};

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
        return json({
          success: false,
          message: "Periksa nama, email, dan password. Password minimal 8 karakter."
        }, 400);
      }

      const normalizedEmail = email.trim().toLowerCase();
      const passwordHash = await bcrypt.hash(password, 12);

      const client = createClient(env);

      try {
        await client.connect();
        await client.query("BEGIN");

        let result;

        for (let attempt = 0; attempt < 5; attempt++) {
          const referralCode = createReferralCode();

          try {
            result = await client.query(
              `INSERT INTO users
               (name, email, password_hash, referral_code)
               VALUES ($1, $2, $3, $4)
               RETURNING id, name, email, referral_code`,
              [
                name.trim(),
                normalizedEmail,
                passwordHash,

    // REGISTRASI
if (
  url.pathname === "/api/auth/register" &&
  request.method === "POST"
) {
  if (!env.JWT_SECRET) {
    return json({
      success: false,
      message: "Konfigurasi keamanan belum tersedia."
    }, 503);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({
      success: false,
      message: "Format permintaan tidak valid."
    }, 400);
  }

  const { name, email, password } = body || {};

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
    return json({
      success: false,
      message: "Periksa nama, email, dan password. Password minimal 8 karakter."
    }, 400);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 12);
  const client = createClient(env);

  try {
    await client.connect();
    await client.query("BEGIN");

    let result;

    for (let attempt = 0; attempt < 5; attempt++) {
      const referralCode = createReferralCode();

      try {
        result = await client.query(
          `INSERT INTO users
           (name, email, password_hash, referral_code)
           VALUES ($1, $2, $3, $4)
           RETURNING id, name, email, referral_code`,
          [
            name.trim(),
            normalizedEmail,
            passwordHash,
            referralCode
          ]
        );

        break;
      } catch (error) {
        const collision =
          error.code === "23505" &&
          String(error.constraint || "").includes("referral_code");

        if (collision && attempt < 4) {
          continue;
        }

        throw error;
      }
    }

    if (!result) {
      throw new Error("Gagal membuat kode referral.");
    }

    const user = result.rows[0];

    // Buat wallet dengan bonus pendaftaran 500 koin
    await client.query(
      `INSERT INTO wallets
       (user_id, coins, earned_coins, purchased_coins)
       VALUES ($1, 500, 500, 0)`,
      [user.id]
    );

    // Catat bonus pendaftaran ke riwayat transaksi
    await client.query(
      `INSERT INTO coin_transactions
       (user_id, coin_type, amount, description, reference_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        user.id,
        "registration_bonus",
        500,
        "Bonus pendaftaran VidooCash",
        `registration:${user.id}`
      ]
    );

    const token = await createToken(
      user.id,
      env.JWT_SECRET
    );

    await client.query("COMMIT");

    return json({
      success: true,
      message: "Pendaftaran berhasil. Kamu mendapatkan bonus 500 koin.",
      bonusCoins: 500,
      token,
      user
    }, 201);

  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});

    console.error("Registration error:", error.message);

    if (
      error.code === "23505" &&
      String(error.constraint || "").toLowerCase().includes("email")
    ) {
      return json({
        success: false,
        message: "Email sudah terdaftar."
      }, 409);
    }

    return json({
      success: false,
      message: "Pendaftaran gagal."
    }, 500);

  } finally {
    await client.end().catch(() => {});
  }
}            

    // LOGIN
    if (
      url.pathname === "/api/auth/login" &&
      request.method === "POST"
    ) {
      if (!env.JWT_SECRET) {
        return json({
          success: false,
          message: "Konfigurasi keamanan belum tersedia."
        }, 503);
      }

      let body;

      try {
        body = await request.json();
      } catch {
        return json({
          success: false,
          message: "Format permintaan tidak valid."
        }, 400);
      }

      const { email, password } = body || {};

      if (
        typeof email !== "string" ||
        typeof password !== "string" ||
        !validEmail(email.trim()) ||
        password.length < 1 ||
        password.length > 128
      ) {
        return json({
          success: false,
          message: "Email atau password tidak valid."
        }, 400);
      }

      const client = createClient(env);

      try {
        await client.connect();

        const result = await client.query(
          `SELECT id, name, email, password_hash
           FROM users
           WHERE email = $1`,
          [email.trim().toLowerCase()]
        );

        if (!result.rows.length) {
          return json({
            success: false,
            message: "Email atau password salah."
          }, 401);
        }

        const user = result.rows[0];

        const valid = await bcrypt.compare(
          password,
          user.password_hash
        );

        if (!valid) {
          return json({
            success: false,
            message: "Email atau password salah."
          }, 401);
        }

        const token = await createToken(
          user.id,
          env.JWT_SECRET
        );

        return json({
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
        console.error("Login error:", error.message);

        return json({
          success: false,
          message: "Login gagal."
        }, 500);

      } finally {
        await client.end().catch(() => {});
      }
    }

    // PROFIL PENGGUNA
    if (
      url.pathname === "/api/user/profile" &&
      request.method === "GET"
    ) {
      if (!env.JWT_SECRET) {
        return json({
          success: false,
          message: "Konfigurasi keamanan belum tersedia."
        }, 503);
      }

      const authorization = request.headers.get("Authorization") || "";
      const token = authorization.startsWith("Bearer ")
        ? authorization.slice(7)
        : "";

      const payload = await verifyToken(token, env.JWT_SECRET);

      if (!payload) {
        return json({
          success: false,
          message: "Token tidak valid atau sudah kedaluwarsa."
        }, 401);
      }

      const client = createClient(env);

      try {
        await client.connect();

        const result = await client.query(
          `SELECT
             u.id,
             u.name,
             u.email,
             u.referral_code,
             COALESCE(w.coins, 0) AS coins,
             COALESCE(w.earned_coins, 0) AS earned_coins,
             COALESCE(w.purchased_coins, 0) AS purchased_coins,
             EXISTS (
               SELECT 1
               FROM vip_subscriptions v
               WHERE v.user_id = u.id
               AND v.expires_at > NOW()
             ) AS is_vip
           FROM users u
           LEFT JOIN wallets w ON w.user_id = u.id
           WHERE u.id = $1`,
          [payload.userId]
        );

        if (!result.rows.length) {
          return json({
            success: false,
            message: "Pengguna tidak ditemukan."
          }, 404);
        }

        return json({
          success: true,
          message: "Profil berhasil diambil.",
          user: result.rows[0]
        });

      } catch (error) {
        console.error("Profile error:", error.message);

        return json({
          success: false,
          message: "Gagal mengambil profil."
        }, 500);

      } finally {
        await client.end().catch(() => {});
      }
    }

// STATUS CHECK-IN HARIAN
if (
  url.pathname === "/api/checkin/status" &&
  request.method === "GET"
) {

if (!env.JWT_SECRET) {
  return json({
    success: false,
    message: "Konfigurasi keamanan belum tersedia."
  }, 503);
}  
  
  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  const payload = await verifyToken(token, env.JWT_SECRET);

  if (!payload) {
    return json({
      success: false,
      message: "Token tidak valid atau sudah kedaluwarsa."
    }, 401);
  }

  const client = createClient(env);

  try {
    await client.connect();

    const result = await client.query(
      `SELECT checkin_date, ad_verified
       FROM daily_checkins
       WHERE user_id = $1
       AND checkin_date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date`,
      [payload.userId]
    );

    return json({
      success: true,
      checkedIn: result.rows.length > 0,
      rewardCoins: 20,
      rewardEnabled: false,
      adVerified: result.rows.length > 0
        ? result.rows[0].ad_verified
        : false,
      message: "Hadiah menunggu verifikasi iklan."
    });

  } catch (error) {
    console.error("Check-in status error:", error.message);

    return json({
      success: false,
      message: "Gagal memeriksa status check-in."
    }, 500);

  } finally {
    await client.end().catch(() => {});
  }
}
    
// SALDO KOIN PENGGUNA
if (
  url.pathname === "/api/user/wallet" &&
  request.method === "GET"
) {
  if (!env.JWT_SECRET) {
    return json({
      success: false,
      message: "Konfigurasi keamanan belum tersedia."
    }, 503);
  }

  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  const payload = await verifyToken(token, env.JWT_SECRET);

  if (!payload) {
    return json({
      success: false,
      message: "Token tidak valid atau sudah kedaluwarsa."
    }, 401);
  }

  const client = createClient(env);

  try {
    await client.connect();

    const result = await client.query(
      `SELECT coins, earned_coins, purchased_coins
       FROM wallets
       WHERE user_id = $1`,
      [payload.userId]
    );

    if (!result.rows.length) {
      return json({
        success: false,
        message: "Dompet pengguna tidak ditemukan."
      }, 404);
    }

    return json({
      success: true,
      message: "Saldo koin berhasil diambil.",
      wallet: result.rows[0]
    });

  } catch (error) {
    console.error("Wallet error:", error.message);

    return json({
      success: false,
      message: "Gagal mengambil saldo koin."
    }, 500);

  } finally {
    await client.end().catch(() => {});
  }
}    
    
    return json({
      success: false,
      message: "Endpoint tidak ditemukan."
    }, 404);
  }
};
