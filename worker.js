
import { Client } from "pg";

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
      return json({ app: "VidooCash", status: "online" });
    }

    if (url.pathname === "/api/health") {
      return json({
        success: true,
        backend: "Cloudflare Workers",
        databaseConfigured: Boolean(env.HYPERDRIVE)
      });
    }

    if (
      url.pathname === "/api/test-db" ||
      url.pathname === "/api/check-tables"
    ) {
      if (url.pathname === "/api/check-tables" &&
          request.headers.get("Authorization") !==
          `Bearer ${env.ADMIN_SECRET}`) {
        return json({ success: false, message: "Akses ditolak." }, 401);
      }

      const client = new Client({
        connectionString: env.HYPERDRIVE.connectionString
      });

      try {
        await client.connect();

        if (url.pathname === "/api/test-db") {
          const result = await client.query("SELECT NOW() AS database_time");
          return json({
            success: true,
            message: "Koneksi Neon berhasil!",
            databaseTime: result.rows[0].database_time
          });
        }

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
        console.error("Database query failed:", error.message);
        return json({
          success: false,
          message: "Pemeriksaan database gagal."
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
