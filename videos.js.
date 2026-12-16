
const express = require("express");
const db = require("./database");

const router = express.Router();

// Melihat daftar serial
router.get("/", async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, title, description, thumbnail_url, created_at
       FROM video_series
       WHERE is_published = TRUE
       ORDER BY created_at DESC`
    );

    res.json({
      success: true,
      videos: result.rows
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Daftar video belum tersedia."
    });
  }
});

// Melihat episode sebuah serial
router.get("/:seriesId/episodes", async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, episode_number, title, description,
              video_url, thumbnail_url, duration_seconds
       FROM video_episodes
       WHERE series_id = $1
       AND is_published = TRUE
       ORDER BY episode_number ASC`,
      [req.params.seriesId]
    );

    res.json({
      success: true,
      episodes: result.rows
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Episode belum tersedia."
    });
  }
});

module.exports = router;
