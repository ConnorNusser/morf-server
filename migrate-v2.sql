-- Migration: Remove users table, add username/profile_picture_url to posts and workouts

-- Add columns to feed_posts if they don't exist
ALTER TABLE feed_posts ADD COLUMN IF NOT EXISTS username TEXT NOT NULL DEFAULT '';
ALTER TABLE feed_posts ADD COLUMN IF NOT EXISTS profile_picture_url TEXT;

-- Add columns to user_workouts if they don't exist
ALTER TABLE user_workouts ADD COLUMN IF NOT EXISTS username TEXT NOT NULL DEFAULT '';
ALTER TABLE user_workouts ADD COLUMN IF NOT EXISTS profile_picture_url TEXT;

-- Drop foreign key constraints
ALTER TABLE feed_posts DROP CONSTRAINT IF EXISTS feed_posts_user_id_fkey;
ALTER TABLE user_workouts DROP CONSTRAINT IF EXISTS user_workouts_user_id_fkey;

-- Drop the users table (no longer needed)
DROP TABLE IF EXISTS users CASCADE;
