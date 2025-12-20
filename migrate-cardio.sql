-- Migration: Add cardio fields to user_workouts
-- Run this on your production database

ALTER TABLE user_workouts
ADD COLUMN IF NOT EXISTS total_distance_meters REAL DEFAULT 0,
ADD COLUMN IF NOT EXISTS total_cardio_seconds INTEGER DEFAULT 0;
