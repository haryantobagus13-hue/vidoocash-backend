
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

    if (url.pathname === "/api/test-db") {
      const client = new Client({
        connectionString: env.HYPERDRIVE.connectionString
      });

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
        console.error("Database test failed:", error.message);

        return json({
          success: false,
          message: "Koneksi database gagal."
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

// GitHub deployment test
