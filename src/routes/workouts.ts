import { Router } from 'express';
import { query, queryOne } from '../db';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

// POST /api/workouts - Save a workout to the feed
router.post('/', async (req, res) => {
  try {
    const userId = req.headers['x-user-id'] as string;
    const { id, title, duration_seconds, exercise_count, set_count, total_volume, total_distance_meters, total_cardio_seconds, exercises, feed_data, username, profile_picture_url } = req.body;

    if (!userId || !title) {
      return res.status(400).json({ error: 'User ID and title required' });
    }

    // Generate ID if not provided
    const workoutId = id || `workout_${Date.now()}`;

    const result = await query(`
      INSERT INTO user_workouts (id, user_id, username, profile_picture_url, title, duration_seconds, exercise_count, set_count, total_volume, total_distance_meters, total_cardio_seconds, exercises, feed_data)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING *
    `, [workoutId, userId, username || '', profile_picture_url || null, title, duration_seconds, exercise_count, set_count, total_volume, total_distance_meters || 0, total_cardio_seconds || 0, JSON.stringify(exercises || []), JSON.stringify(feed_data || { likes: [], comments: [] })]);

    res.status(201).json(result[0]);
  } catch (error) {
    console.error('Error saving workout:', error);
    res.status(500).json({ error: 'Failed to save workout' });
  }
});

// GET /api/workouts - Get workouts feed
router.get('/', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 20;
    const offset = parseInt(req.query.offset as string) || 0;

    const workouts = await query(`
      SELECT id, user_id, username, profile_picture_url, title, duration_seconds,
        exercise_count, set_count, total_volume, total_distance_meters, total_cardio_seconds,
        exercises, feed_data, created_at
      FROM user_workouts
      ORDER BY created_at DESC
      LIMIT $1 OFFSET $2
    `, [limit, offset]);

    res.json(workouts);
  } catch (error) {
    console.error('Error fetching workouts:', error);
    res.status(500).json({ error: 'Failed to fetch workouts' });
  }
});

// POST /api/workouts/:id/like - Toggle like on a workout
router.post('/:id/like', async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.headers['x-user-id'] as string;
    const { username, profile_picture_url } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'User ID required' });
    }

    const workout = await queryOne<{ feed_data: any }>(`
      SELECT feed_data FROM user_workouts WHERE id = $1
    `, [id]);

    if (!workout) {
      return res.status(404).json({ error: 'Workout not found' });
    }

    const feedData = workout.feed_data || { likes: [], comments: [] };
    const likes = feedData.likes || [];
    const existingIndex = likes.findIndex((l: any) => l.user_id === userId);

    if (existingIndex >= 0) {
      likes.splice(existingIndex, 1);
    } else {
      likes.push({
        user_id: userId,
        username: username || '',
        profile_picture_url,
        created_at: new Date().toISOString()
      });
    }

    feedData.likes = likes;

    await query(`
      UPDATE user_workouts SET feed_data = $1 WHERE id = $2
    `, [JSON.stringify(feedData), id]);

    res.json({ success: true, liked: existingIndex < 0 });
  } catch (error) {
    console.error('Error toggling like:', error);
    res.status(500).json({ error: 'Failed to toggle like' });
  }
});

// POST /api/workouts/:id/comment - Add comment to a workout
router.post('/:id/comment', async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.headers['x-user-id'] as string;
    const { text, username, profile_picture_url } = req.body;

    if (!userId || !text) {
      return res.status(400).json({ error: 'User ID and text required' });
    }

    const workout = await queryOne<{ feed_data: any }>(`
      SELECT feed_data FROM user_workouts WHERE id = $1
    `, [id]);

    if (!workout) {
      return res.status(404).json({ error: 'Workout not found' });
    }

    const feedData = workout.feed_data || { likes: [], comments: [] };
    const comments = feedData.comments || [];

    const newComment = {
      id: uuidv4(),
      user_id: userId,
      username: username || '',
      profile_picture_url,
      text,
      created_at: new Date().toISOString()
    };

    comments.push(newComment);
    feedData.comments = comments;

    await query(`
      UPDATE user_workouts SET feed_data = $1 WHERE id = $2
    `, [JSON.stringify(feedData), id]);

    res.status(201).json(newComment);
  } catch (error) {
    console.error('Error adding comment:', error);
    res.status(500).json({ error: 'Failed to add comment' });
  }
});

// DELETE /api/workouts/:id/comment/:commentId - Delete a comment
router.delete('/:id/comment/:commentId', async (req, res) => {
  try {
    const { id, commentId } = req.params;
    const userId = req.headers['x-user-id'] as string;

    const workout = await queryOne<{ feed_data: any; user_id: string }>(`
      SELECT feed_data, user_id FROM user_workouts WHERE id = $1
    `, [id]);

    if (!workout) {
      return res.status(404).json({ error: 'Workout not found' });
    }

    const feedData = workout.feed_data || { likes: [], comments: [] };
    const comments = feedData.comments || [];
    const commentIndex = comments.findIndex((c: any) => c.id === commentId);

    if (commentIndex < 0) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    const comment = comments[commentIndex];
    if (comment.user_id !== userId && workout.user_id !== userId) {
      return res.status(403).json({ error: 'Not authorized' });
    }

    comments.splice(commentIndex, 1);
    feedData.comments = comments;

    await query(`
      UPDATE user_workouts SET feed_data = $1 WHERE id = $2
    `, [JSON.stringify(feedData), id]);

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting comment:', error);
    res.status(500).json({ error: 'Failed to delete comment' });
  }
});

export default router;
