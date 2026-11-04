import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import * as archiverModule from 'archiver';
import { getDatabase } from '../db/database.js';
import { config } from '../config.js';
import { authenticateToken, requireWrite } from '../middleware/auth.js';
import {
  getBackupConfig,
  setBackupDirectory,
  executeAutoBackup,
  getDailyHistoryLogs,
  pruneAutoBackupLogs,
} from '../services/autoBackupService.js';

const router = Router();

// System settings, optimization and backups require Write (Admin & Marketing) authentication
router.use(authenticateToken);
router.use(requireWrite);

// GET /api/backup/stats - System and storage stats
router.get('/stats', (req, res) => {
  try {
    const db = getDatabase();

    // Database file stats
    let dbSize = 0;
    if (fs.existsSync(config.DB_PATH)) {
      dbSize = fs.statSync(config.DB_PATH).size;
    }

    // Counts
    const vehicleCount = db ? db.prepare('SELECT COUNT(*) as count FROM vehicle_models').get().count : 0;
    const specCount = db ? db.prepare('SELECT COUNT(*) as count FROM model_specifications').get().count : 0;
    const dictCount = db ? db.prepare('SELECT COUNT(*) as count FROM specification_dictionary').get().count : 0;
    const colorCount = db ? db.prepare('SELECT COUNT(*) as count FROM vehicle_colors').get().count : 0;
    const imageCount = db ? db.prepare('SELECT COUNT(*) as count FROM vehicle_color_images').get().count : 0;

    // Uploads folder size
    function getDirSize(dir) {
      if (!fs.existsSync(dir)) return 0;
      let total = 0;
      const files = fs.readdirSync(dir);
      for (const file of files) {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
          total += getDirSize(fullPath);
        } else {
          total += stat.size;
        }
      }
      return total;
    }
    const uploadsSize = getDirSize(config.UPLOADS_DIR);

    res.json({
      success: true,
      stats: {
        dbSize,
        uploadsSize,
        vehicleCount,
        specCount,
        dictCount,
        colorCount,
        imageCount,
        dbPath: config.DB_PATH,
        uploadsDir: config.UPLOADS_DIR,
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        memoryUsage: process.memoryUsage(),
      },
    });
  } catch (err) {
    console.error('Backup stats error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/backup/auto-status - Auto backup configuration, status, and history
router.get('/auto-status', (req, res) => {
  try {
    const backupConfig = getBackupConfig();
    const historyLogs = getDailyHistoryLogs(10);
    const latestRun = historyLogs.length > 0 ? historyLogs[0] : null;

    // Check if database file exists in backup root
    let isDbSyncedInBackup = false;
    if (backupConfig.backupDir && fs.existsSync(backupConfig.backupDir)) {
      const destDbPath = path.join(backupConfig.backupDir, backupConfig.dbName);
      isDbSyncedInBackup = fs.existsSync(destDbPath);
    }

    res.json({
      success: true,
      config: backupConfig,
      latestRun,
      isDbSyncedInBackup,
      historyLogs,
    });
  } catch (err) {
    console.error('Auto backup status error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/backup/set-folder - Update backup target directory
router.post('/set-folder', (req, res) => {
  try {
    const { folderPath } = req.body;
    if (!folderPath) {
      return res.status(400).json({ success: false, error: 'Folder path is required.' });
    }

    const updatedConfig = setBackupDirectory(folderPath);

    if (req.emitChange) {
      req.emitChange('backup', 'config_update', updatedConfig);
    }

    res.json({
      success: true,
      message: 'Backup directory updated successfully.',
      config: updatedConfig,
    });
  } catch (err) {
    console.error('Set backup folder error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/backup/sync-now - Execute auto backup immediately
router.post('/sync-now', async (req, res) => {
  try {
    const result = await executeAutoBackup();

    if (req.emitChange) {
      req.emitChange('backup', 'sync_completed', result);
    }

    res.json({
      success: true,
      message: 'Auto backup executed successfully.',
      result,
    });
  } catch (err) {
    console.error('Sync backup error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/backup/history - Get daily history logs
router.get('/history', (req, res) => {
  try {
    const historyLogs = getDailyHistoryLogs(10);
    res.json({
      success: true,
      logs: historyLogs,
    });
  } catch (err) {
    console.error('Fetch backup logs error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/backup/optimize - Vacuum & compact database
router.post('/optimize', (req, res) => {
  try {
    const db = getDatabase();
    if (!db) {
      return res.status(500).json({ success: false, error: 'Database not initialized.' });
    }
    const sizeBefore = fs.existsSync(config.DB_PATH) ? fs.statSync(config.DB_PATH).size : 0;

    db.exec('VACUUM;');
    db.pragma('optimize;');

    const sizeAfter = fs.existsSync(config.DB_PATH) ? fs.statSync(config.DB_PATH).size : 0;
    const reclaimed = Math.max(0, sizeBefore - sizeAfter);

    res.json({
      success: true,
      message: 'Database compacted and optimized successfully.',
      sizeBefore,
      sizeAfter,
      reclaimedBytes: reclaimed,
    });
  } catch (err) {
    console.error('Optimize error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/backup/download - Full application backup zip (database + uploaded images)
router.get('/download', (req, res) => {
  try {
    const zipName = 'moto_spec_backup.zip';

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);

    const createZip = (opts) => {
      if (archiverModule.ZipArchive) return new archiverModule.ZipArchive(opts);
      if (typeof archiverModule.default === 'function') return archiverModule.default('zip', opts);
      if (typeof archiverModule === 'function') return archiverModule('zip', opts);
      throw new Error('No compatible archiver zip constructor found');
    };

    const archive = createZip({
      zlib: { level: 9 },
    });

    archive.on('error', (err) => {
      console.error('Archiver error:', err);
      if (!res.headersSent) {
        res.status(500).json({ success: false, error: err.message });
      }
    });

    archive.pipe(res);

    // 1. Add SQLite Database file directly into root of zip (no data folder)
    const dbFileName = config.DB_PATH ? path.basename(config.DB_PATH) : 'car_spec.sqlite';
    if (fs.existsSync(config.DB_PATH)) {
      archive.file(config.DB_PATH, { name: dbFileName });
    }

    // 2. Add Uploaded car images and assets directly into uploads/
    if (fs.existsSync(config.UPLOADS_DIR)) {
      const uploadFiles = fs.readdirSync(config.UPLOADS_DIR);
      for (const file of uploadFiles) {
        const fullPath = path.join(config.UPLOADS_DIR, file);
        const stat = fs.statSync(fullPath);
        if (stat.isFile() && !file.startsWith('.')) {
          archive.file(fullPath, { name: `uploads/${file}` });
        }
      }
    }

    archive.finalize();
  } catch (err) {
    console.error('Backup download error:', err);
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: err.message });
    }
  }
});

export default router;
