-- Morf Feed Server Database Schema (v2 - no users table)

-- Feed posts table
CREATE TABLE IF NOT EXISTS feed_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  username TEXT NOT NULL DEFAULT '',
  profile_picture_url TEXT,
  text TEXT NOT NULL DEFAULT '',
  media JSONB DEFAULT '[]'::jsonb,  -- Array of {url, type} objects
  feed_data JSONB DEFAULT '{"likes": [], "comments": []}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_feed_posts_user_id ON feed_posts(user_id);
CREATE INDEX IF NOT EXISTS idx_feed_posts_created_at ON feed_posts(created_at DESC);

-- User workouts table (for feed display)
CREATE TABLE IF NOT EXISTS user_workouts (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL,
  username TEXT NOT NULL DEFAULT '',
  profile_picture_url TEXT,
  title TEXT NOT NULL,
  duration_seconds INTEGER,
  exercise_count INTEGER,
  set_count INTEGER,
  total_volume REAL,
  total_distance_meters REAL DEFAULT 0,
  total_cardio_seconds INTEGER DEFAULT 0,
  exercises JSONB,
  feed_data JSONB DEFAULT '{"likes": [], "comments": []}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_workouts_user_id ON user_workouts(user_id);
CREATE INDEX IF NOT EXISTS idx_user_workouts_created_at ON user_workouts(created_at DESC);

-- App logs table
CREATE TABLE IF NOT EXISTS app_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  device_id TEXT NOT NULL,
  username TEXT,
  level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error')),
  category TEXT NOT NULL CHECK (category IN ('sync', 'workout', 'auth', 'ai', 'general')),
  event TEXT NOT NULL,
  message TEXT,
  context JSONB
);

CREATE INDEX IF NOT EXISTS idx_app_logs_device ON app_logs(device_id);
CREATE INDEX IF NOT EXISTS idx_app_logs_level ON app_logs(level);
CREATE INDEX IF NOT EXISTS idx_app_logs_category ON app_logs(category);
CREATE INDEX IF NOT EXISTS idx_app_logs_created_at ON app_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_logs_device_created ON app_logs(device_id, created_at DESC);

-- Trigger to update updated_at on feed_posts
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS feed_posts_updated_at ON feed_posts;
CREATE TRIGGER feed_posts_updated_at
  BEFORE UPDATE ON feed_posts
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();
