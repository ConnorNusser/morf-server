import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const BACKUP_DIR = path.join(__dirname, '..', 'backups');
const MEDIA_DIR = path.join(__dirname, '..', 'media');

async function main() {
  const archiveName = process.argv[2];

  if (!archiveName) {
    console.log('Usage: npm run restore -- <backup-archive.tar.gz>');
    console.log('\nAvailable backups:');

    if (fs.existsSync(BACKUP_DIR)) {
      const files = fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith('.tar.gz'));
      if (files.length === 0) {
        console.log('  No backups found in ./backups/');
      } else {
        files.forEach(f => console.log(`  - ${f}`));
      }
    } else {
      console.log('  No backups directory found');
    }
    process.exit(1);
  }

  // Find archive
  let archivePath = archiveName;
  if (!fs.existsSync(archivePath)) {
    archivePath = path.join(BACKUP_DIR, archiveName);
  }
  if (!fs.existsSync(archivePath)) {
    console.error(`Archive not found: ${archiveName}`);
    process.exit(1);
  }

  console.log('=== Restoring Backup ===\n');
  console.log(`Archive: ${archivePath}`);

  // Extract archive
  console.log('\nExtracting archive...');
  const tempDir = path.join(BACKUP_DIR, 'temp-restore');
  fs.mkdirSync(tempDir, { recursive: true });
  execSync(`tar -xzf "${archivePath}" -C "${tempDir}"`, { stdio: 'inherit' });

  // Find extracted folder
  const extractedDirs = fs.readdirSync(tempDir);
  if (extractedDirs.length === 0) {
    console.error('Archive appears to be empty');
    process.exit(1);
  }
  const backupFolder = path.join(tempDir, extractedDirs[0]);

  // 1. Restore database
  console.log('\nRestoring database...');
  const dbDumpPath = path.join(backupFolder, 'database.sql');
  if (fs.existsSync(dbDumpPath)) {
    try {
      // Restore using Docker
      execSync(`cat "${dbDumpPath}" | docker exec -i morph-server-db-1 psql -U morph morph`, { stdio: 'pipe' });
      console.log('  Database restored');
    } catch (error) {
      console.error('  Failed to restore database. Is Docker running?');
      console.error('  Make sure the containers are up: docker-compose up -d');
    }
  } else {
    console.log('  No database dump found in archive');
  }

  // 2. Restore media files
  console.log('\nRestoring media files...');
  const mediaBackupPath = path.join(backupFolder, 'media');
  if (fs.existsSync(mediaBackupPath)) {
    // Clear existing media
    if (fs.existsSync(MEDIA_DIR)) {
      fs.rmSync(MEDIA_DIR, { recursive: true });
    }
    fs.cpSync(mediaBackupPath, MEDIA_DIR, { recursive: true });
    const fileCount = countFiles(MEDIA_DIR);
    console.log(`  Restored ${fileCount} media files`);
  } else {
    console.log('  No media files in archive');
  }

  // Clean up
  fs.rmSync(tempDir, { recursive: true });

  console.log('\n=== Restore Complete ===');
  console.log('Run `docker-compose up` to start the server');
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
