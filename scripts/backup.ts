import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const BACKUP_DIR = path.join(__dirname, '..', 'backups');
const MEDIA_DIR = path.join(__dirname, '..', 'media');

async function main() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupName = `morph-backup-${timestamp}`;
  const backupPath = path.join(BACKUP_DIR, backupName);

  console.log('=== Creating Backup ===\n');

  // Create backup directory
  fs.mkdirSync(backupPath, { recursive: true });

  // 1. Dump database using Docker
  console.log('Dumping database...');
  const dbDumpPath = path.join(backupPath, 'database.sql');
  try {
    execSync(`docker exec morph-server-db-1 pg_dump -U morph morph > "${dbDumpPath}"`, { stdio: 'pipe' });
    console.log(`  Database dumped to ${dbDumpPath}`);
  } catch (error) {
    console.error('  Failed to dump database. Is Docker running?');
    console.error('  Make sure the containers are up: docker-compose up -d');
    process.exit(1);
  }

  // 2. Copy media files
  console.log('\nCopying media files...');
  const mediaBackupPath = path.join(backupPath, 'media');

  if (fs.existsSync(MEDIA_DIR)) {
    fs.cpSync(MEDIA_DIR, mediaBackupPath, { recursive: true });
    const fileCount = countFiles(mediaBackupPath);
    console.log(`  Copied ${fileCount} media files`);
  } else {
    fs.mkdirSync(mediaBackupPath, { recursive: true });
    console.log('  No media files to copy');
  }

  // 3. Create archive
  console.log('\nCreating archive...');
  const archivePath = `${backupPath}.tar.gz`;
  execSync(`tar -czf "${archivePath}" -C "${BACKUP_DIR}" "${backupName}"`, { stdio: 'inherit' });

  // Clean up uncompressed backup
  fs.rmSync(backupPath, { recursive: true });

  const stats = fs.statSync(archivePath);
  const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);

  console.log(`\n=== Backup Complete ===`);
  console.log(`Archive: ${archivePath}`);
  console.log(`Size: ${sizeMB} MB`);
  console.log(`\nTo restore on another machine:`);
  console.log(`  1. Copy ${path.basename(archivePath)} to the new machine`);
  console.log(`  2. Run: npm run restore -- ${path.basename(archivePath)}`);
}

function countFiles(dir: string): number {
  let count = 0;
  const items = fs.readdirSync(dir);
  for (const item of items) {
    const itemPath = path.join(dir, item);
    if (fs.statSync(itemPath).isDirectory()) {
      count += countFiles(itemPath);
    } else {
      count++;
    }
  }
  return count;
}

main().catch(console.error);
