import { Router } from 'express';
import { query } from '../db';

const router = Router();

// GET /api/feed - Combined workout + post feed
router.get('/', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 20;
    const offset = parseInt(req.query.offset as string) || 0;

    // Get workouts with user info
    const workouts = await query(`
      SELECT
        w.id, 'workout' as type, w.user_id, w.title, w.duration_seconds,
        w.exercise_count, w.set_count, w.total_volume, w.exercises,
        w.feed_data, w.created_at,
        u.username, u.profile_picture_url
      FROM user_workouts w
      LEFT JOIN users u ON u.id = w.user_id
      ORDER BY w.created_at DESC
      LIMIT $1 OFFSET $2
    `, [limit, offset]);

    // Get posts with user info
    const posts = await query(`
      SELECT
        p.id, 'post' as type, p.user_id, p.text, p.media_url, p.media_type,
        p.feed_data, p.created_at,
        u.username, u.profile_picture_url
      FROM feed_posts p
      LEFT JOIN users u ON u.id = p.user_id
      ORDER BY p.created_at DESC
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
