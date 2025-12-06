import { Router } from 'express';
import { query } from '../db';

const router = Router();

// POST /api/logs - Create a log entry
router.post('/', async (req, res) => {
  try {
    const { device_id, username, level, category, event, message, context } = req.body;

    if (!device_id || !level || !category || !event) {
      return res.status(400).json({ error: 'device_id, level, category, and event are required' });
    }

    const result = await query(`
      INSERT INTO app_logs (device_id, username, level, category, event, message, context)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id, created_at
    `, [device_id, username || null, level, category, event, message || null, context ? JSON.stringify(context) : null]);

    res.status(201).json({ success: true, id: result[0].id });
  } catch (error) {
    console.error('Error creating log:', error);
    res.status(500).json({ error: 'Failed to create log' });
  }
});

// POST /api/logs/batch - Create multiple log entries
router.post('/batch', async (req, res) => {
  try {
    const { logs } = req.body;

    if (!Array.isArray(logs) || logs.length === 0) {
      return res.status(400).json({ error: 'logs array is required' });
    }

    let inserted = 0;
    for (const log of logs) {
      const { device_id, username, level, category, event, message, context } = log;
      if (device_id && level && category && event) {
        await query(`
          INSERT INTO app_logs (device_id, username, level, category, event, message, context)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
        `, [device_id, username || null, level, category, event, message || null, context ? JSON.stringify(context) : null]);
        inserted++;
      }
    }

    res.status(201).json({ success: true, inserted });
  } catch (error) {
    console.error('Error creating batch logs:', error);
    res.status(500).json({ error: 'Failed to create logs' });
  }
});

// GET /api/logs - Get recent logs (for debugging)
router.get('/', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string) || 100, 1000);
    const level = req.query.level as string;
    const category = req.query.category as string;
    const device_id = req.query.device_id as string;

    let sql = `
      SELECT id, created_at, device_id, username, level, category, event, message, context
      FROM app_logs
      WHERE 1=1
    `;
    const params: any[] = [];
    let paramIndex = 1;

    if (level) {
      sql += ` AND level = $${paramIndex++}`;
      params.push(level);
    }
    if (category) {
      sql += ` AND category = $${paramIndex++}`;
      params.push(category);
    }
    if (device_id) {
      sql += ` AND device_id = $${paramIndex++}`;
      params.push(device_id);
    }

    sql += ` ORDER BY created_at DESC LIMIT $${paramIndex}`;
    params.push(limit);

    const logs = await query(sql, params);
    res.json(logs);
  } catch (error) {
    console.error('Error fetching logs:', error);
    res.status(500).json({ error: 'Failed to fetch logs' });
  }
});

// GET /api/logs/errors - Get recent errors only
router.get('/errors', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string) || 100, 1000);

    const logs = await query(`
      SELECT id, created_at, device_id, username, category, event, message, context
      FROM app_logs
      WHERE level = 'error'
      ORDER BY created_at DESC
      LIMIT $1
    `, [limit]);

    res.json(logs);
  } catch (error) {
    console.error('Error fetching error logs:', error);
    res.status(500).json({ error: 'Failed to fetch error logs' });
  }
});

// DELETE /api/logs/cleanup - Delete logs older than 30 days
router.delete('/cleanup', async (req, res) => {
  try {
    const result = await query(`
      DELETE FROM app_logs
      WHERE created_at < NOW() - INTERVAL '30 days'
    `);

    res.json({ success: true, deleted: result.length || 0 });
  } catch (error) {
    console.error('Error cleaning up logs:', error);
    res.status(500).json({ error: 'Failed to cleanup logs' });
  }
});

export default router;
