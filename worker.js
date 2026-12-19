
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

function base64url(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  bytes.forEach(byte => binary += String.fromCharCode(byte));
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function decodeBase64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

async function createToken(user, secret) {
  const header = base64url(JSON.stringify({
    alg: "HS256",
    typ: "JWT"
  }));

  const payload = base64url(JSON.stringify({
    sub: user.id,
    email: user.email,
    role: user.role || "user",
    exp: Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60
  }));

  const unsignedToken = `${header}.${payload}`;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(unsignedToken)
  );

  let binary = "";
  new Uint8Array(signature).forEach(byte => {
    binary += String.fromCharCode(byte);
  });

  const encoded = btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");

  return `${unsignedToken}.${encoded}`;
}

async function verifyToken(token, secret) {
  try {
    if (!secret || !token) return null;

    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const unsignedToken = `${parts[0]}.${parts[1]}`;

    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const signature = parts[2].replace(/-/g, "+").replace(/_/g, "/");
    const padded = signature + "=".repeat((4 - signature.length % 4) % 4);
    const binary = atob(padded);

    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));

    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      bytes,
      new TextEncoder().encode(unsignedToken)
    );

    if (!valid) return null;

    const payload = JSON.parse(decodeBase64url(parts[1]));

    if (
      !payload.sub ||
      !payload.exp ||
      payload.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

function generateReferralCode() {
  return "VDC" + Math.random().toString(36).substring(2, 9).toUpperCase();
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function createClient(env) {
  if (!env.HYPERDRIVE?.connectionString) {
    throw new Error("Hyperdrive belum dikonfigurasi.");
  }

  return new Client({
    connectionString: env.HYPERDRIVE.connectionString,
    ssl: { rejectUnauthorized: false }
  });
}

async function getAuthenticatedUser(request, env) {
  const authorization = request.headers.get("Authorization") || "";

  if (!authorization.startsWith("Bearer ")) return null;

  const payload = await verifyToken(
    authorization.substring(7),
    env.JWT_SECRET
  );

  if (!payload) return null;

  let client;

  try {
    client = createClient(env);
    await client.connect();

    const result = await client.query(
      "SELECT id, name, email, role FROM users WHERE id = $1",
      [payload.sub]
    );

    return result.rows[0] || null;
  } catch (error) {
    console.error("Authentication database error:", error.message);
    return { _databaseError: true };
  } finally {
    if (client) await client.end().catch(() => {});
  }
}

function authenticationDatabaseError(user) {
  return !!(user && user._databaseError === true);
}

function unauthorized(message = "Sesi berakhir. Silakan login kembali.") {
  return json({ success: false, message }, 401);
}

function databaseUnavailable(
  message = "Database sedang bermasalah. Silakan coba lagi."
) {
  return json({ success: false, message }, 503);
}

async function ensureWatchHistoryTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS watch_history (
      id BIGSERIAL PRIMARY KEY,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      series_id BIGINT NOT NULL REFERENCES video_series(id) ON DELETE CASCADE,
      episode_id BIGINT REFERENCES video_episodes(id) ON DELETE SET NULL,
      episode_number INTEGER NOT NULL DEFAULT 1,
      position_seconds NUMERIC(12,3) NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, series_id)
    )
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS watch_history_user_updated_idx
    ON watch_history(user_id, updated_at DESC)
  `);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    if (path === "/" && request.method === "GET") {
      return json({
        success: true,
        message: "VidooCash API aktif"
      });
    }

    // HEALTH CHECK
    if (path === "/api/health" && request.method === "GET") {
      return json({
        success: true,
        backend: "Cloudflare Workers",
        databaseConfigured: !!env.HYPERDRIVE
      });
    }

    // TEST DATABASE
    if (path === "/api/test-db" && request.method === "GET") {
      let client;

      try {
        client = createClient(env);
        await client.connect();

        const result = await client.query(
          "SELECT NOW() AS database_time"
        );

        return json({
          success: true,
          database: "Neon PostgreSQL",
          time: result.rows[0].database_time
        });
      } catch (error) {
        console.error("Database test error:", error.message);
        return databaseUnavailable("Koneksi database gagal.");
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // CHECK TABLES
    if (path === "/api/check-tables" && request.method === "GET") {
      const authorization = request.headers.get("Authorization") || "";

      if (
        !env.ADMIN_SECRET ||
        authorization !== `Bearer ${env.ADMIN_SECRET}`
      ) {
        return json({
          success: false,
          message: "Akses ditolak."
        }, 401);
      }

      let client;

      try {
        client = createClient(env);
        await client.connect();

        const result = await client.query(`
          SELECT table_name
          FROM information_schema.tables
          WHERE table_schema = 'public'
          ORDER BY table_name
        `);

        return json({
          success: true,
          tables: result.rows.map(row => row.table_name)
        });
      } catch (error) {
        console.error("Check tables error:", error.message);
        return databaseUnavailable("Gagal memeriksa tabel.");
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // PENDAFTARAN
    if (path === "/api/auth/register" && request.method === "POST") {
      let body;

      try {
        body = await request.json();
      } catch {
        return json({
          success: false,
          message: "Data pendaftaran tidak valid."
        }, 400);
      }

      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!name || !email || !password) {
        return json({
          success: false,
          message: "Nama, email, dan password wajib diisi."
        }, 400);
      }

      if (!validEmail(email)) {
        return json({
          success: false,
          message: "Format email tidak valid."
        }, 400);
      }

      if (password.length < 6) {
        return json({
          success: false,
          message: "Password minimal 6 karakter."
        }, 400);
      }

      if (!env.JWT_SECRET) {
        return databaseUnavailable(
          "Konfigurasi keamanan server belum lengkap."
        );
      }

      let client;

      try {
        client = createClient(env);
        await client.connect();
        await client.query("BEGIN");

        const existing = await client.query(
          "SELECT id FROM users WHERE email = $1",
          [email]
        );

        if (existing.rows.length) {
          await client.query("ROLLBACK");

          return json({
            success: false,
            message: "Email sudah terdaftar."
          }, 409);
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const referralCode = generateReferralCode();

        const userResult = await client.query(`
          INSERT INTO users (
            name, email, password_hash, referral_code, role
          )
          VALUES ($1, $2, $3, $4, 'user')
          RETURNING id, name, email, role
        `, [
          name,
          email,
          passwordHash,
          referralCode
        ]);

        const user = userResult.rows[0];

        // BONUS PENDAFTARAN 500 KOIN TETAP AKTIF.
        await client.query(`
          INSERT INTO wallets (
            user_id, coins, earned_coins, purchased_coins
          )
          VALUES ($1, 500, 500, 0)
        `, [user.id]);

        await client.query(`
          INSERT INTO coin_transactions (
            user_id, coin_type, amount, description, reference_id
          )
          VALUES ($1, 'earned', 500, 'Bonus pendaftaran', $2)
        `, [
          user.id,
          `register-${user.id}`
        ]);

        await client.query("COMMIT");

        const token = await createToken(user, env.JWT_SECRET);

        return json({
          success: true,
          message: "Pendaftaran berhasil.",
          user,
          token
        }, 201);
      } catch (error) {
        if (client) {
          await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Register error:", error.message);

        return databaseUnavailable(
          "Pendaftaran gagal. Silakan coba lagi."
        );
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // LOGIN
    if (path === "/api/auth/login" && request.method === "POST") {
      let body;

      try {
        body = await request.json();
      } catch {
        return json({
          success: false,
          message: "Data login tidak valid."
        }, 400);
      }

      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!email || !password) {
        return json({
          success: false,
          message: "Email dan password wajib diisi."
        }, 400);
      }

      if (!env.JWT_SECRET) {
        return databaseUnavailable(
          "Konfigurasi keamanan server belum lengkap."
        );
      }

      let client;

      try {
        client = createClient(env);
        await client.connect();

        const result = await client.query(`
          SELECT id, name, email, password_hash, role
          FROM users
          WHERE email = $1
        `, [email]);

        if (!result.rows.length) {
          return json({
            success: false,
            message: "Email atau password salah."
          }, 401);
        }

        const user = result.rows[0];

        if (!(await bcrypt.compare(password, user.password_hash))) {
          return json({
            success: false,
            message: "Email atau password salah."
          }, 401);
        }

        const token = await createToken(user, env.JWT_SECRET);

        return json({
          success: true,
          message: "Login berhasil.",
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role
          },
          token
        });
      } catch (error) {
        console.error("Login error:", error.message);
        return databaseUnavailable("Login gagal. Silakan coba lagi.");
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // PROFIL PENGGUNA DAN VIP
    if (path === "/api/user/profile" && request.method === "GET") {
      const user = await getAuthenticatedUser(request, env);

      if (authenticationDatabaseError(user)) {
        return databaseUnavailable();
      }

      if (!user) return unauthorized();

      let client;

      try {
        client = createClient(env);
        await client.connect();

        const result = await client.query(`
          SELECT
            u.id,
            u.name,
            u.email,
            u.role,
            u.referral_code,

            COALESCE(w.coins, 0)::bigint AS coins,
            COALESCE(w.earned_coins, 0)::bigint AS earned_coins,
            COALESCE(w.purchased_coins, 0)::bigint AS purchased_coins,

            (vip.id IS NOT NULL) AS is_vip,
            vip.plan AS vip_plan,
            vip.starts_at AS vip_starts_at,
            vip.expires_at AS vip_expires_at,

            COALESCE(r.total_referrals, 0)::int AS total_referrals,
            COALESCE(r.qualified_referrals, 0)::int AS qualified_referrals

          FROM users u

          LEFT JOIN wallets w ON w.user_id = u.id

          LEFT JOIN LATERAL (
            SELECT id, plan, starts_at, expires_at
            FROM vip_subscriptions
            WHERE user_id = u.id
              AND starts_at <= NOW()
              AND expires_at > NOW()
            ORDER BY expires_at DESC
            LIMIT 1
          ) vip ON TRUE

          LEFT JOIN LATERAL (
            SELECT
              COUNT(*) AS total_referrals,
              COUNT(*) FILTER (
                WHERE qualified_at IS NOT NULL
              ) AS qualified_referrals
            FROM referrals
            WHERE inviter_id = u.id
          ) r ON TRUE

          WHERE u.id = $1
        `, [user.id]);

        if (!result.rows.length) return unauthorized();

        return json({
          success: true,
          user: result.rows[0]
        });
      } catch (error) {
        console.error("Profile error:", error.message);
        return databaseUnavailable(
          "Gagal mengambil profil. Silakan coba lagi."
        );
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // STATUS CHECK-IN HARIAN
    if (path === "/api/checkin/status" && request.method === "GET") {
      const user = await getAuthenticatedUser(request, env);

      if (authenticationDatabaseError(user)) {
        return databaseUnavailable();
      }

      if (!user) return unauthorized("Silakan login kembali.");

      let client;

      try {
        client = createClient(env);
        await client.connect();

        const result = await client.query(`
          SELECT checkin_date
          FROM daily_checkins
          WHERE user_id = $1
            AND checkin_date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date
          LIMIT 1
        `, [user.id]);

        const checkedIn = result.rows.length > 0;

        return json({
          success: true,
          checkedIn,
          rewardCoins: 20,
          rewardEnabled: true,
          message: checkedIn
            ? "Check-in hari ini sudah berhasil."
            : "Kamu bisa klaim 20 koin gratis hari ini."
        });
      } catch (error) {
        console.error("Check-in status error:", error.message);
        return databaseUnavailable(
          "Gagal mengambil status check-in."
        );
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // KLAIM CHECK-IN GRATIS 20 KOIN
    if (path === "/api/checkin/claim" && request.method === "POST") {
      const user = await getAuthenticatedUser(request, env);

      if (authenticationDatabaseError(user)) {
        return databaseUnavailable();
      }

      if (!user) return unauthorized("Silakan login kembali.");

      let client;

      try {
        client = createClient(env);
        await client.connect();
        await client.query("BEGIN");

        // Database mencegah klaim ganda pada tanggal Jakarta yang sama.
        const claim = await client.query(`
          INSERT INTO daily_checkins (
            user_id,
            checkin_date,
            ad_verified
          )
          VALUES (
            $1,
            (NOW() AT TIME ZONE 'Asia/Jakarta')::date,
            FALSE
          )
          ON CONFLICT (user_id, checkin_date)
          DO NOTHING
          RETURNING checkin_date
        `, [user.id]);

        if (!claim.rows.length) {
          await client.query("ROLLBACK");

          return json({
            success: false,
            alreadyClaimed: true,
            rewardCoins: 20,
            message: "Check-in hari ini sudah diklaim."
          }, 409);
        }

        const wallet = await client.query(`
          INSERT INTO wallets (
            user_id,
            coins,
            earned_coins,
            purchased_coins
          )
          VALUES ($1, 20, 20, 0)

          ON CONFLICT (user_id)
          DO UPDATE SET
            coins = wallets.coins + 20,
            earned_coins = wallets.earned_coins + 20,
            updated_at = NOW()

          RETURNING coins, earned_coins, purchased_coins
        `, [user.id]);

        const checkinDate = claim.rows[0].checkin_date;
        const dateText = String(checkinDate).slice(0, 10);

        await client.query(`
          INSERT INTO coin_transactions (
            user_id,
            coin_type,
            amount,
            description,
            reference_id
          )
          VALUES (
            $1,
            'earned',
            20,
            'Hadiah check-in harian',
            $2
          )
        `, [
          user.id,
          `checkin-${user.id}-${dateText}`
        ]);

        await client.query("COMMIT");

        return json({
          success: true,
          alreadyClaimed: false,
          rewardCoins: 20,
          checkinDate: dateText,
          wallet: wallet.rows[0],
          message: "Berhasil! 20 koin check-in sudah ditambahkan."
        });
      } catch (error) {
        if (client) {
          await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Check-in claim error:", error.message);

        return databaseUnavailable(
          "Klaim check-in gagal. Silakan coba lagi."
        );
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // DOMPET PENGGUNA
    if (path === "/api/user/wallet" && request.method === "GET") {
      const user = await getAuthenticatedUser(request, env);

      if (authenticationDatabaseError(user)) {
        return databaseUnavailable();
      }

      if (!user) return unauthorized("Silakan login kembali.");

      let client;

      try {
        client = createClient(env);
        await client.connect();

        const result = await client.query(`
          SELECT coins, earned_coins, purchased_coins
          FROM wallets
          WHERE user_id = $1
        `, [user.id]);

        return json({
          success: true,
          wallet: result.rows[0] || {
            coins: 0,
            earned_coins: 0,
            purchased_coins: 0
          }
        });
      } catch (error) {
        console.error("Wallet error:", error.message);
        return databaseUnavailable("Gagal mengambil data dompet.");
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // ADMIN: TAMBAH VIDEO
    if (path === "/api/admin/videos" && request.method === "POST") {
      const user = await getAuthenticatedUser(request, env);

      if (authenticationDatabaseError(user)) {
        return databaseUnavailable();
      }

      if (!user) return unauthorized("Silakan login sebagai admin.");

      if (user.role !== "admin") {
        return json({
          success: false,
          message: "Hanya admin yang boleh mengunggah video."
        }, 403);
      }

      let body;

      try {
        body = await request.json();
      } catch {
        return json({
          success: false,
          message: "Data video tidak valid."
        }, 400);
      }

      const title = String(body.title || "").trim();
      const description = String(body.description || "").trim();
      const thumbnailUrl = String(body.thumbnail_url || "").trim();
      const videoUrl = String(body.video_url || "").trim();
      const durationSeconds = Number(body.duration_seconds);

      // Durasi harus berupa bilangan bulat positif yang aman.
      if (
        !title ||
        !videoUrl ||
        !Number.isSafeInteger(durationSeconds) ||
        durationSeconds <= 0
      ) {
        return json({
          success: false,
          message: "Judul, URL video, dan durasi bilangan bulat positif wajib diisi."
        }, 400);
      }

      if (!validHttpUrl(videoUrl)) {
        return json({
          success: false,
          message: "URL video tidak valid."
        }, 400);
      }

      if (thumbnailUrl && !validHttpUrl(thumbnailUrl)) {
        return json({
          success: false,
          message: "URL thumbnail tidak valid."
        }, 400);
      }

      let client;

      try {
        client = createClient(env);
        await client.connect();
        await client.query("BEGIN");

        const seriesResult = await client.query(`
          INSERT INTO video_series (
            title,
            description,
            thumbnail_url,
            is_published
          )
          VALUES ($1, $2, $3, TRUE)
          RETURNING id, title, description, thumbnail_url
        `, [
          title,
          description,
          thumbnailUrl || null
        ]);

        const series = seriesResult.rows[0];
        const totalEpisodes = Math.ceil(durationSeconds / 120);

        for (let number = 1; number <= totalEpisodes; number++) {
          const startSeconds = (number - 1) * 120;
          const endSeconds = Math.min(
            number * 120,
            durationSeconds
          );

          await client.query(`
            INSERT INTO video_episodes (
              series_id,
              episode_number,
              title,
              description,
              video_url,
              thumbnail_url,
              duration_seconds,
              start_seconds,
              end_seconds,
              is_published
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)
          `, [
            series.id,
            number,
            `${title} - Episode ${number}`,
            description,
            videoUrl,
            thumbnailUrl || null,
            endSeconds - startSeconds,
            startSeconds,
            endSeconds
          ]);
        }

        await client.query("COMMIT");

        return json({
          success: true,
          message: "Serial video berhasil ditambahkan.",
          video: series,
          totalEpisodes
        }, 201);
      } catch (error) {
        if (client) {
          await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Admin video error:", error.message);
        return databaseUnavailable(
          "Gagal menambahkan serial video."
        );
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // DAFTAR VIDEO DAN PENCARIAN
    if (path === "/api/videos" && request.method === "GET") {
      const search = String(
        url.searchParams.get("q") || ""
      ).trim().slice(0, 100);

      let client;

      try {
        client = createClient(env);
        await client.connect();

        const result = await client.query(`
          SELECT
            s.id,
            s.title,
            s.description,
            s.thumbnail_url,
            s.created_at,
            COUNT(e.id)::int AS total_episodes

          FROM video_series s

          LEFT JOIN video_episodes e
            ON e.series_id = s.id
            AND e.is_published = TRUE

          WHERE s.is_published = TRUE
            AND (
              $1 = ''
              OR s.title ILIKE $2
              OR COALESCE(s.description, '') ILIKE $2
            )

          GROUP BY s.id
          ORDER BY s.created_at DESC
          LIMIT 100
        `, [search, `%${search}%`]);

        return json({
          success: true,
          videos: result.rows
        });
      } catch (error) {
        console.error("Video list error:", error.message);
        return databaseUnavailable(
          "Gagal mengambil daftar video."
        );
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // RIWAYAT TONTONAN: AMBIL
    if (
      path === "/api/user/watch-history" &&
      request.method === "GET"
    ) {
      const user = await getAuthenticatedUser(request, env);

      if (authenticationDatabaseError(user)) {
        return databaseUnavailable();
      }

      if (!user) return unauthorized("Silakan login kembali.");

      let client;

      try {
        client = createClient(env);
        await client.connect();

        await ensureWatchHistoryTable(client);

        const result = await client.query(`
          SELECT
            h.series_id,
            h.episode_id,
            h.episode_number,
            h.position_seconds,
            h.updated_at,

            s.title,
            s.description,
            s.thumbnail_url,

            e.video_url,
            e.start_seconds,
            e.end_seconds,
            e.duration_seconds

          FROM watch_history h

          JOIN video_series s
            ON s.id = h.series_id

          LEFT JOIN video_episodes e
            ON e.id = h.episode_id

          WHERE h.user_id = $1
            AND s.is_published = TRUE

          ORDER BY h.updated_at DESC
        `, [user.id]);

        return json({
          success: true,
          history: result.rows
        });
      } catch (error) {
        console.error("Watch history read error:", error.message);
        return databaseUnavailable(
          "Gagal mengambil riwayat tontonan."
        );
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // RIWAYAT TONTONAN: SIMPAN
    if (
      path === "/api/user/watch-history" &&
      request.method === "POST"
    ) {
      const user = await getAuthenticatedUser(request, env);

      if (authenticationDatabaseError(user)) {
        return databaseUnavailable();
      }

      if (!user) return unauthorized("Silakan login kembali.");

      let body;

      try {
        body = await request.json();
      } catch {
        return json({
          success: false,
          message: "Data riwayat tidak valid."
        }, 400);
      }

      const seriesId = Number(body.series_id);
      const episodeId = Number(body.episode_id);
      const episodeNumber = Number(body.episode_number);
      const position = Number(body.position_seconds);

      if (
        !Number.isSafeInteger(seriesId) || seriesId <= 0 ||
        !Number.isSafeInteger(episodeId) || episodeId <= 0 ||
        !Number.isSafeInteger(episodeNumber) || episodeNumber <= 0 ||
        !Number.isFinite(position) || position < 0
      ) {
        return json({
          success: false,
          message: "Informasi episode atau posisi tidak valid."
        }, 400);
      }

      let client;

      try {
        client = createClient(env);
        await client.connect();

        await ensureWatchHistoryTable(client);

        const validEpisode = await client.query(`
          SELECT e.id
          FROM video_episodes e

          JOIN video_series s
            ON s.id = e.series_id

          WHERE e.id = $1
            AND e.series_id = $2
            AND e.episode_number = $3
            AND e.is_published = TRUE
            AND s.is_published = TRUE
        `, [episodeId, seriesId, episodeNumber]);

        if (!validEpisode.rows.length) {
          return json({
            success: false,
            message: "Episode tidak ditemukan atau belum dipublikasikan."
          }, 404);
        }

        await client.query(`
          INSERT INTO watch_history (
            user_id,
            series_id,
            episode_id,
            episode_number,
            position_seconds,
            updated_at
          )
          VALUES ($1, $2, $3, $4, $5, NOW())

          ON CONFLICT (user_id, series_id)
          DO UPDATE SET
            episode_id = EXCLUDED.episode_id,
            episode_number = EXCLUDED.episode_number,
            position_seconds = EXCLUDED.position_seconds,
            updated_at = NOW()
        `, [
          user.id,
          seriesId,
          episodeId,
          episodeNumber,
          position
        ]);

        return json({
          success: true,
          message: "Riwayat tontonan tersimpan."
        });
      } catch (error) {
        console.error("Watch history save error:", error.message);
        return databaseUnavailable(
          "Gagal menyimpan riwayat tontonan."
        );
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // DETAIL VIDEO DAN EPISODE
    const videoDetailMatch = path.match(/^\/api\/videos\/(\d+)$/);

    if (videoDetailMatch && request.method === "GET") {
      const seriesId = Number(videoDetailMatch[1]);

      let client;

      try {
        client = createClient(env);
        await client.connect();

        const seriesResult = await client.query(`
          SELECT
            id,
            title,
            description,
            thumbnail_url,
            created_at
          FROM video_series
          WHERE id = $1
            AND is_published = TRUE
        `, [seriesId]);

        if (!seriesResult.rows.length) {
          return json({
            success: false,
            message: "Video tidak ditemukan."
          }, 404);
        }

        const episodesResult = await client.query(`
          SELECT
            id,
            series_id,
            episode_number,
            title,
            description,
            video_url,
            thumbnail_url,
            duration_seconds,
            start_seconds,
            end_seconds
          FROM video_episodes
          WHERE series_id = $1
            AND is_published = TRUE
          ORDER BY episode_number ASC
        `, [seriesId]);

        return json({
          success: true,
          video: seriesResult.rows[0],
          episodes: episodesResult.rows
        });
      } catch (error) {
        console.error("Video detail error:", error.message);
        return databaseUnavailable(
          "Gagal mengambil detail video."
        );
      } finally {
        if (client) await client.end().catch(() => {});
      }
    }

    // ENDPOINT TIDAK DITEMUKAN
    return json({
      success: false,
      message: "Endpoint tidak ditemukan."
    }, 404);
  }
};
