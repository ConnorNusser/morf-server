import { Router } from 'express';
import { query, queryOne } from '../db';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const userId = req.headers['x-user-id'] as string;
    const uploadDir = path.join(__dirname, '../../media', userId || 'unknown');
    fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || (file.mimetype.includes('video') ? '.mp4' : '.jpg');
    cb(null, `${Date.now()}-${Math.random().toString(36).substr(2, 9)}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max per file
    files: 10, // Max 10 files
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/quicktime'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type'));
    }
  }
});

// GET /api/posts - Get all posts
router.get('/', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 20;
    const offset = parseInt(req.query.offset as string) || 0;

    const posts = await query(`
      SELECT id, user_id, username, profile_picture_url, text, media, feed_data, created_at
      FROM feed_posts
      ORDER BY created_at DESC
      LIMIT $1 OFFSET $2
    `, [limit, offset]);

    res.json(posts);
  } catch (error) {
    console.error('Error fetching posts:', error);
    res.status(500).json({ error: 'Failed to fetch posts' });
  }
});

// POST /api/posts - Create a new post with multiple media
router.post('/', upload.array('media', 10), async (req, res) => {
  try {
    const userId = req.headers['x-user-id'] as string;
    const { text, username, profile_picture_url } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'User ID required' });
    }

    // Build media array from uploaded files
    const media: Array<{ url: string; type: 'video' | 'image' }> = [];
    const files = req.files as Express.Multer.File[] | undefined;

    if (files && files.length > 0) {
      for (const file of files) {
        media.push({
          url: `/media/${userId}/${file.filename}`,
          type: file.mimetype.includes('video') ? 'video' : 'image'
        });
      }
    }

    const result = await query(`
      INSERT INTO feed_posts (user_id, username, profile_picture_url, text, media)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `, [userId, username || '', profile_picture_url || null, text || '', JSON.stringify(media)]);

    res.status(201).json(result[0]);
  } catch (error) {
    console.error('Error creating post:', error);
    res.status(500).json({ error: 'Failed to create post' });
  }
});

// POST /api/posts/:id/like - Toggle like on a post
router.post('/:id/like', async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.headers['x-user-id'] as string;
    const { username, profile_picture_url } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'User ID required' });
    }

    const post = await queryOne<{ feed_data: any }>(`
      SELECT feed_data FROM feed_posts WHERE id = $1
    `, [id]);

    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const feedData = post.feed_data || { likes: [], comments: [] };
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
      UPDATE feed_posts SET feed_data = $1 WHERE id = $2
    `, [JSON.stringify(feedData), id]);

    res.json({ success: true, liked: existingIndex < 0 });
  } catch (error) {
    console.error('Error toggling like:', error);
    res.status(500).json({ error: 'Failed to toggle like' });
  }
});

// POST /api/posts/:id/comment - Add comment to a post
router.post('/:id/comment', async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.headers['x-user-id'] as string;
    const { text, username, profile_picture_url } = req.body;

    if (!userId || !text) {
      return res.status(400).json({ error: 'User ID and text required' });
    }

    const post = await queryOne<{ feed_data: any }>(`
      SELECT feed_data FROM feed_posts WHERE id = $1
    `, [id]);

    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const feedData = post.feed_data || { likes: [], comments: [] };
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
      UPDATE feed_posts SET feed_data = $1 WHERE id = $2
    `, [JSON.stringify(feedData), id]);

    res.status(201).json(newComment);
  } catch (error) {
    console.error('Error adding comment:', error);
    res.status(500).json({ error: 'Failed to add comment' });
  }
});

// DELETE /api/posts/:id/comment/:commentId - Delete a comment
router.delete('/:id/comment/:commentId', async (req, res) => {
  try {
    const { id, commentId } = req.params;
    const userId = req.headers['x-user-id'] as string;

    const post = await queryOne<{ feed_data: any; user_id: string }>(`
      SELECT feed_data, user_id FROM feed_posts WHERE id = $1
    `, [id]);

    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const feedData = post.feed_data || { likes: [], comments: [] };
    const comments = feedData.comments || [];
    const commentIndex = comments.findIndex((c: any) => c.id === commentId);

    if (commentIndex < 0) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    const comment = comments[commentIndex];
    // Only allow comment author or post author to delete
    if (comment.user_id !== userId && post.user_id !== userId) {
      return res.status(403).json({ error: 'Not authorized' });
    }

    comments.splice(commentIndex, 1);
    feedData.comments = comments;

    await query(`
      UPDATE feed_posts SET feed_data = $1 WHERE id = $2
    `, [JSON.stringify(feedData), id]);

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting comment:', error);
    res.status(500).json({ error: 'Failed to delete comment' });
  }
});

export default router;
