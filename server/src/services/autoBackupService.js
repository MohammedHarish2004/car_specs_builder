import fs from 'fs';
import path from 'path';
import { config } from '../config.js';
import { getDatabase } from '../db/database.js';
import { emitEntityChange } from '../socket.js';

/**
 * Initialize auto backup schema tables if not existing
 */
export function initAutoBackupSchema() {
  const db = getDatabase();
  if (!db) return;

  db.exec(`
    CREATE TABLE IF NOT EXISTS auto_backup_settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS auto_backup_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      status TEXT NOT NULL,
      db_synced INTEGER DEFAULT 1,
      backed_up INTEGER DEFAULT 0,
      skipped INTEGER DEFAULT 0,
      deleted INTEGER DEFAULT 0,
      details TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_auto_backup_logs_run_at 
    ON auto_backup_logs(run_at DESC);
  `);
}

/**
 * Get active backup directory and settings
 */
export function getBackupConfig() {
  initAutoBackupSchema();
  const db = getDatabase();
  let backupDir = null;

  // 1. Check database setting
  if (db) {
    try {
      const row = db.prepare("SELECT value FROM auto_backup_settings WHERE key = 'backup_directory'").get();
      if (row && row.value) {
        backupDir = row.value;
      }
    } catch (e) {
      console.error('[AutoBackup] Error reading backup directory from DB:', e);
    }
  }

  // 2. Fallback to storage-config.json
  if (!backupDir && fs.existsSync(config.CONFIG_FILE)) {
    try {
      const raw = fs.readFileSync(config.CONFIG_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed.backupDir) {
        backupDir = parsed.backupDir;
      }
    } catch (e) {}
  }

  const dbName = config.DB_PATH ? path.basename(config.DB_PATH) : 'car_spec.sqlite';

  return {
    backupDir: backupDir ? path.resolve(backupDir) : '',
    isConfigured: !!backupDir && fs.existsSync(backupDir),
    dbName,
    dbPath: config.DB_PATH,
    uploadsDir: config.UPLOADS_DIR,
    autoBackupTime: '12:00 AM',
  };
}

/**
 * Save new backup directory location
 */
export function setBackupDirectory(targetPath) {
  if (!targetPath || typeof targetPath !== 'string') {
    throw new Error('A valid backup directory path is required.');
  }

  const resolved = path.resolve(targetPath.trim());
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }

  initAutoBackupSchema();
  const db = getDatabase();

  // Save in DB
  if (db) {
    db.prepare(`
      INSERT INTO auto_backup_settings (key, value, updated_at)
      VALUES ('backup_directory', ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = CURRENT_TIMESTAMP
    `).run(resolved);
  }

  // Also update storage-config.json
  try {
    let currentConfig = {};
    if (fs.existsSync(config.CONFIG_FILE)) {
      currentConfig = JSON.parse(fs.readFileSync(config.CONFIG_FILE, 'utf8'));
    }
    currentConfig.backupDir = resolved;
    fs.writeFileSync(config.CONFIG_FILE, JSON.stringify(currentConfig, null, 2), 'utf8');
  } catch (e) {
    console.error('[AutoBackup] Failed to update storage-config.json:', e);
  }

  console.log(`[AutoBackup] Backup directory set to: ${resolved}`);
  return getBackupConfig();
}

/**
 * Recursively list all files in a directory with relative paths
 */
function getAllFilesRelative(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  let results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(getAllFilesRelative(fullPath, base));
    } else if (entry.isFile() && !entry.name.startsWith('.')) {
      const relPath = path.relative(base, fullPath);
      results.push({ relPath, fullPath });
    }
  }
  return results;
}

/**
 * Execute full backup:
 * 1. Copies active SQLite DB file directly into root of backupDir
 * 2. Mirrors all vehicle images/files into backupDir/uploads
 * 3. Removes deleted files from backupDir/uploads
 * 4. Logs the run in auto_backup_logs table
 */
export async function executeAutoBackup() {
  initAutoBackupSchema();
  const db = getDatabase();
  const cfg = getBackupConfig();

  if (!cfg.backupDir) {
    throw new Error('Please select a backup directory first.');
  }

  const backupDir = cfg.backupDir;
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const runDate = new Date();
  let dbSynced = false;
  let backedUp = 0;
  let skipped = 0;
  let deleted = 0;
  let errorMsg = null;

  try {
    // 1. Sync Database file to ROOT of backup directory
    const dbFileName = cfg.dbName || 'car_spec.sqlite';
    const destDbPath = path.join(backupDir, dbFileName);

    if (config.DB_PATH && fs.existsSync(config.DB_PATH)) {
      if (db && typeof db.backup === 'function') {
        try {
          await db.backup(destDbPath);
          dbSynced = true;
        } catch (backupErr) {
          console.warn('[AutoBackup] db.backup() threw, falling back to copyFileSync:', backupErr.message);
          fs.copyFileSync(config.DB_PATH, destDbPath);
          dbSynced = true;
        }
      } else {
        fs.copyFileSync(config.DB_PATH, destDbPath);
        dbSynced = true;
      }
    }

    // 2. Sync Uploads folder to backupDir/uploads
    const destUploadsDir = path.join(backupDir, 'uploads');
    if (!fs.existsSync(destUploadsDir)) {
      fs.mkdirSync(destUploadsDir, { recursive: true });
    }

    const srcUploads = config.UPLOADS_DIR;
    const srcFiles = srcUploads && fs.existsSync(srcUploads) ? getAllFilesRelative(srcUploads) : [];
    const srcFileMap = new Map();

    for (const src of srcFiles) {
      srcFileMap.set(src.relPath, src.fullPath);
      const destFilePath = path.join(destUploadsDir, src.relPath);
      const destFileDir = path.dirname(destFilePath);

      if (!fs.existsSync(destFileDir)) {
        fs.mkdirSync(destFileDir, { recursive: true });
      }

      let shouldCopy = true;
      if (fs.existsSync(destFilePath)) {
        const srcStat = fs.statSync(src.fullPath);
        const destStat = fs.statSync(destFilePath);
        if (srcStat.size === destStat.size && Math.abs(srcStat.mtimeMs - destStat.mtimeMs) < 1000) {
          shouldCopy = false;
          skipped++;
        }
      }

      if (shouldCopy) {
        fs.copyFileSync(src.fullPath, destFilePath);
        backedUp++;
      }
    }

    // 3. Remove files from destUploadsDir that no longer exist in source uploads
    const destFiles = getAllFilesRelative(destUploadsDir);
    for (const dest of destFiles) {
      if (!srcFileMap.has(dest.relPath)) {
        try {
          fs.unlinkSync(dest.fullPath);
          deleted++;
        } catch (unlinkErr) {
          console.error(`[AutoBackup] Failed to remove unwanted backup file ${dest.fullPath}:`, unlinkErr);
        }
      }
    }

  } catch (err) {
    console.error('[AutoBackup] Error during backup execution:', err);
    errorMsg = err.message;
  }

  const status = errorMsg ? 'FAILED' : 'SUCCESS';
  let details = 'No deleted files';
  if (errorMsg) {
    details = `Error: ${errorMsg}`;
  } else if (deleted > 0) {
    details = `${deleted} unwanted file(s) removed`;
  }

  // 4. Save record to auto_backup_logs
  if (db) {
    try {
      db.prepare(`
        INSERT INTO auto_backup_logs (run_at, status, db_synced, backed_up, skipped, deleted, details)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        runDate.toISOString(),
        status,
        dbSynced ? 1 : 0,
        backedUp,
        skipped,
        deleted,
        details
      );

      // Auto-delete old logs before the latest 10
      pruneAutoBackupLogs(10);
    } catch (logErr) {
      console.error('[AutoBackup] Error saving backup log to DB:', logErr);
    }
  }

  // 5. Emit websocket event for live UI update
  try {
    emitEntityChange('backup', 'execute', {
      status,
      dbSynced,
      backedUp,
      skipped,
      deleted,
      details,
      runAt: runDate.toISOString(),
    });
  } catch (e) {}

  if (errorMsg) {
    throw new Error(errorMsg);
  }

  return {
    success: true,
    status,
    dbSynced,
    dbName: cfg.dbName,
    backedUp,
    skipped,
    deleted,
    details,
    runAt: runDate.toISOString(),
    backupDir: cfg.backupDir,
  };
}

/**
 * Get daily history logs (retaining strictly the latest 10 runs)
 */
export function getDailyHistoryLogs(limit = 10) {
  initAutoBackupSchema();
  const db = getDatabase();
  if (!db) return [];

  // Ensure any old logs beyond the latest limit are automatically purged
  pruneAutoBackupLogs(limit);

  try {
    const rows = db.prepare(`
      SELECT 
        id,
        run_at as runAt,
        status,
        db_synced as dbSynced,
        backed_up as backedUp,
        skipped,
        deleted,
        details
      FROM auto_backup_logs
      ORDER BY id DESC
      LIMIT ?
    `).all(limit);

    return rows.map((r) => ({
      ...r,
      dbSynced: Boolean(r.dbSynced),
    }));
  } catch (e) {
    console.error('[AutoBackup] Failed to fetch history logs:', e);
    return [];
  }
}

/**
 * Automatically delete older logs before the latest N logs (default: 10)
 */
export function pruneAutoBackupLogs(keepCount = 10) {
  initAutoBackupSchema();
  const db = getDatabase();
  if (!db) return;

  try {
    const result = db.prepare(`
      DELETE FROM auto_backup_logs 
      WHERE id NOT IN (
        SELECT id FROM auto_backup_logs 
        ORDER BY id DESC 
        LIMIT ?
      )
    `).run(keepCount);

    if (result.changes > 0) {
      console.log(`[AutoBackup] Auto-deleted ${result.changes} old backup log(s). Keeping latest ${keepCount} logs.`);
    }
  } catch (e) {
    console.error('[AutoBackup] Error pruning backup logs:', e);
  }
}

/**
 * Schedule automated backup every night at 12:00 AM (midnight)
 */
let midnightTimer = null;

export function startAutoBackupScheduler() {
  if (midnightTimer) {
    clearTimeout(midnightTimer);
    midnightTimer = null;
  }

  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());

  console.log(`[AutoBackup] Scheduler active. Next midnight sync in ${Math.round(msUntilMidnight / 1000 / 60)} minutes.`);

  midnightTimer = setTimeout(async () => {
    try {
      const cfg = getBackupConfig();
      if (cfg.backupDir && fs.existsSync(cfg.backupDir)) {
        console.log('[AutoBackup] Executing scheduled midnight backup...');
        await executeAutoBackup();
        console.log('[AutoBackup] Scheduled midnight backup completed.');
      } else {
        console.log('[AutoBackup] Midnight sync skipped: no backup folder configured.');
      }
    } catch (err) {
      console.error('[AutoBackup] Scheduled backup failed:', err);
    } finally {
      pruneAutoBackupLogs();
      startAutoBackupScheduler(); // Reschedule for next midnight
    }
  }, msUntilMidnight);
}

export function stopAutoBackupScheduler() {
  if (midnightTimer) {
    clearTimeout(midnightTimer);
    midnightTimer = null;
    console.log('[AutoBackup] Scheduler stopped.');
  }
}

