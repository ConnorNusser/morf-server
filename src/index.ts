import express from 'express';
import cors from 'cors';
import path from 'path';
import feedRouter from './routes/feed';
import postsRouter from './routes/posts';
import workoutsRouter from './routes/workouts';
import logsRouter from './routes/logs';

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Serve uploaded media files
app.use('/media', express.static(path.join(__dirname, '../media')));

// API Routes
app.use('/api/feed', feedRouter);
app.use('/api/posts', postsRouter);
app.use('/api/workouts', workoutsRouter);
app.use('/api/logs', logsRouter);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`Morf Feed Server running on port ${PORT}`);
});
