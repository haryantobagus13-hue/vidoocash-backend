-- VidooCash: status serial dan jumlah episode yang direncanakan
-- Jalankan manual oleh pemilik database Neon setelah meninjau file ini.
BEGIN;

ALTER TABLE video_series
  ADD COLUMN IF NOT EXISTS planned_episode_count INTEGER NOT NULL DEFAULT 1;

ALTER TABLE video_series
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ongoing';

-- Serial lama tetap aman: jumlah rencana minimal mengikuti episode yang sudah ada.
UPDATE video_series s
SET planned_episode_count = GREATEST(
  COALESCE(s.planned_episode_count, 1),
  COALESCE((
    SELECT COUNT(*)::INTEGER
    FROM video_episodes e
    WHERE e.series_id = s.id AND e.is_published = TRUE
  ), 0),
  1
);

UPDATE video_series
SET status = 'ongoing'
WHERE status IS NULL OR status NOT IN ('ongoing', 'completed');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'video_series_status_check'
      AND conrelid = 'video_series'::regclass
  ) THEN
    ALTER TABLE video_series
      ADD CONSTRAINT video_series_status_check
      CHECK (status IN ('ongoing', 'completed'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'video_series_planned_episode_count_check'
      AND conrelid = 'video_series'::regclass
  ) THEN
    ALTER TABLE video_series
      ADD CONSTRAINT video_series_planned_episode_count_check
      CHECK (planned_episode_count BETWEEN 1 AND 500);
  END IF;
END $$;

COMMIT;
