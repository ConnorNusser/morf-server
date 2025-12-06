import { createClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';

// Configuration - set these environment variables
const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY!; // Use service key for full access
const DATABASE_URL = process.env.DATABASE_URL || 'postgres://morph:morph@localhost:5432/morph';

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_KEY environment variables');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
const pool = new Pool({ connectionString: DATABASE_URL });

const MEDIA_DIR = path.join(__dirname, '..', 'media');

async function downloadFile(url: string, destPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const dir = path.dirname(destPath);
    fs.mkdirSync(dir, { recursive: true });

    const file = fs.createWriteStream(destPath);
    const client = url.startsWith('https') ? https : http;

    client.get(url, (response) => {
      if (response.statusCode === 302 || response.statusCode === 301) {
        // Follow redirect
        downloadFile(response.headers.location!, destPath).then(resolve).catch(reject);
        return;
      }

      if (response.statusCode !== 200) {
        reject(new Error(`Failed to download: ${response.statusCode}`));
        return;
      }

      response.pipe(file);
      file.on('finish', () => {
        file.close();
        resolve();
      });
    }).on('error', (err) => {
      fs.unlink(destPath, () => {}); // Delete partial file
      reject(err);
    });
  });
}

async function migrateUsers() {
  console.log('Migrating users...');

  const { data: users, error } = await supabase
    .from('users')
    .select('id, username, profile_picture_url, created_at');

  if (error) {
    console.error('Error fetching users:', error);
    return;
  }

  for (const user of users || []) {
    try {
      await pool.query(`
        INSERT INTO users (id, username, profile_picture_url, created_at)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (id) DO UPDATE SET
          username = EXCLUDED.username,
          profile_picture_url = EXCLUDED.profile_picture_url
      `, [user.id, user.username, user.profile_picture_url, user.created_at]);
    } catch (err) {
      console.error(`Error migrating user ${user.id}:`, err);
    }
  }

  console.log(`Migrated ${users?.length || 0} users`);
}

async function migratePosts() {
  console.log('Migrating posts...');

  const { data: posts, error } = await supabase
    .from('feed_posts')
    .select('*');

  if (error) {
    console.error('Error fetching posts:', error);
    return;
  }

  let mediaCount = 0;

  for (const post of posts || []) {
    try {
      let localMediaUrl: string | null = null;

      // Download media if exists
      if (post.media_url) {
        const ext = post.media_type === 'video' ? 'mp4' : 'jpg';
        const filename = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}.${ext}`;
        const localPath = path.join(MEDIA_DIR, post.user_id, filename);

        try {
          await downloadFile(post.media_url, localPath);
          localMediaUrl = `/media/${post.user_id}/${filename}`;
          mediaCount++;
          console.log(`  Downloaded media for post ${post.id}`);
        } catch (err) {
          console.error(`  Failed to download media for post ${post.id}:`, err);
        }
      }

      await pool.query(`
        INSERT INTO feed_posts (id, user_id, text, media_url, media_type, feed_data, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (id) DO UPDATE SET
          text = EXCLUDED.text,
          media_url = EXCLUDED.media_url,
          media_type = EXCLUDED.media_type,
          feed_data = EXCLUDED.feed_data
      `, [
        post.id,
        post.user_id,
        post.text,
        localMediaUrl,
        post.media_type,
        JSON.stringify(post.feed_data || { likes: [], comments: [] }),
        post.created_at,
        post.updated_at || post.created_at
      ]);
    } catch (err) {
      console.error(`Error migrating post ${post.id}:`, err);
    }
  }

  console.log(`Migrated ${posts?.length || 0} posts (${mediaCount} with media)`);
}

async function migrateWorkouts() {
  console.log('Migrating workouts...');

  const { data: workouts, error } = await supabase
    .from('user_workouts')
    .select('*');

  if (error) {
    console.error('Error fetching workouts:', error);
    return;
  }

  for (const workout of workouts || []) {
    try {
      await pool.query(`
        INSERT INTO user_workouts (id, user_id, title, duration_seconds, exercise_count, set_count, total_volume, exercises, feed_data, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          duration_seconds = EXCLUDED.duration_seconds,
          exercise_count = EXCLUDED.exercise_count,
          set_count = EXCLUDED.set_count,
          total_volume = EXCLUDED.total_volume,
          exercises = EXCLUDED.exercises,
          feed_data = EXCLUDED.feed_data
      `, [
        workout.id,
        workout.user_id,
        workout.title,
        workout.duration_seconds,
        workout.exercise_count,
        workout.set_count,
        workout.total_volume,
        JSON.stringify(workout.exercises || []),
        JSON.stringify(workout.feed_data || { likes: [], comments: [] }),
        workout.created_at
      ]);
    } catch (err) {
      console.error(`Error migrating workout ${workout.id}:`, err);
    }
  }

  console.log(`Migrated ${workouts?.length || 0} workouts`);
}

async function migrateLogs() {
  console.log('Migrating logs...');

  // Fetch logs in batches to handle large volumes
  let offset = 0;
  const batchSize = 1000;
  let totalMigrated = 0;

  while (true) {
    const { data: logs, error } = await supabase
      .from('app_logs')
      .select('*')
      .order('created_at', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (error) {
      console.error('Error fetching logs:', error);
      break;
    }

    if (!logs || logs.length === 0) break;

    for (const log of logs) {
      try {
        await pool.query(`
          INSERT INTO app_logs (id, created_at, device_id, username, level, category, event, message, context)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          ON CONFLICT (id) DO NOTHING
        `, [
          log.id,
          log.created_at,
          log.device_id,
          log.username,
          log.level,
          log.category,
          log.event,
          log.message,
          log.context ? JSON.stringify(log.context) : null
        ]);
        totalMigrated++;
      } catch (err) {
        // Skip individual errors, continue with batch
      }
    }

    offset += batchSize;
    console.log(`  Migrated ${totalMigrated} logs so far...`);

    if (logs.length < batchSize) break;
  }

  console.log(`Migrated ${totalMigrated} logs`);
}

async function deleteFromSupabase() {
  console.log('\nOptional: Delete migrated data from Supabase?');
  console.log('Run with --delete flag to remove data from Supabase after migration');

  if (!process.argv.includes('--delete')) {
    return;
  }

  console.log('Deleting from Supabase...');

  // Delete posts
  const { error: postsError } = await supabase
    .from('feed_posts')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000'); // Delete all

  if (postsError) {
    console.error('Error deleting posts:', postsError);
  } else {
    console.log('Deleted all feed_posts from Supabase');
  }

  // Delete workouts (only feed data, keep for other purposes if needed)
  // Uncomment if you want to delete workouts too:
  // const { error: workoutsError } = await supabase
  //   .from('user_workouts')
  //   .delete()
  //   .neq('id', '00000000-0000-0000-0000-000000000000');

  // Delete logs
  const { error: logsError } = await supabase
    .from('app_logs')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000'); // Delete all

  if (logsError) {
    console.error('Error deleting logs:', logsError);
  } else {
    console.log('Deleted all app_logs from Supabase');
  }

  // Delete media from storage
  const { data: buckets } = await supabase.storage.listBuckets();
  const postMediaBucket = buckets?.find(b => b.name === 'post-media');

  if (postMediaBucket) {
    const { data: files } = await supabase.storage.from('post-media').list();
    if (files && files.length > 0) {
      const paths = files.map(f => f.name);
      await supabase.storage.from('post-media').remove(paths);
      console.log(`Deleted ${paths.length} files from post-media bucket`);
    }
  }
}

async function main() {
  console.log('=== Supabase to Local Migration ===\n');
  console.log(`Supabase URL: ${SUPABASE_URL}`);
  console.log(`Local DB: ${DATABASE_URL}`);
  console.log(`Media directory: ${MEDIA_DIR}\n`);

  // Ensure media directory exists
  fs.mkdirSync(MEDIA_DIR, { recursive: true });

  try {
    await migrateUsers();
    await migratePosts();
    await migrateWorkouts();
    await migrateLogs();
    await deleteFromSupabase();

    console.log('\n=== Migration Complete ===');
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
