import { Router } from 'express';
import { query } from '../db';

const router = Router();

// GET /api/feed - Combined workout + post feed
router.get('/', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 20;
    const offset = parseInt(req.query.offset as string) || 0;

    // Get workouts
    const workouts = await query(`
      SELECT
        id, 'workout' as type, user_id, username, profile_picture_url,
        title, duration_seconds, exercise_count, set_count, total_volume,
        total_distance_meters, total_cardio_seconds,
        exercises, feed_data, created_at
      FROM user_workouts
      ORDER BY created_at DESC
      LIMIT $1 OFFSET $2
    `, [limit, offset]);

    // Get posts
    const posts = await query(`
      SELECT
        id, 'post' as type, user_id, username, profile_picture_url,
        text, media, feed_data, created_at
      FROM feed_posts
      ORDER BY created_at DESC
      LIMIT $1 OFFSET $2
    `, [limit, offset]);

    // Combine and sort by date
    const combined = [...workouts, ...posts].sort((a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    ).slice(0, limit);

    res.json(combined);
  } catch (error) {
    console.error('Error fetching feed:', error);
    res.status(500).json({ error: 'Failed to fetch feed' });
  }
});

export default router;
