import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import archiver from 'archiver';
import { getDatabase } from '../db/database.js';
import { config } from '../config.js';
import { authenticateToken, requireWrite } from '../middleware/auth.js';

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
    const vehicleCount = db.prepare('SELECT COUNT(*) as count FROM vehicle_models').get().count;
    const specCount = db.prepare('SELECT COUNT(*) as count FROM model_specifications').get().count;
    const dictCount = db.prepare('SELECT COUNT(*) as count FROM specification_dictionary').get().count;
    const colorCount = db.prepare('SELECT COUNT(*) as count FROM vehicle_colors').get().count;
    const imageCount = db.prepare('SELECT COUNT(*) as count FROM vehicle_color_images').get().count;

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

// POST /api/backup/optimize - Vacuum & compact database
router.post('/optimize', (req, res) => {
  try {
    const db = getDatabase();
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
    const now = new Date();
    const dateStr = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const zipName = `ArabiaOne_Backup_${dateStr}.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);

    const archive = archiver('zip', {
      zlib: { level: 9 },
    });

    archive.on('error', (err) => {
      console.error('Archiver error:', err);
      if (!res.headersSent) {
        res.status(500).json({ success: false, error: err.message });
      }
    });

    archive.pipe(res);

    // 1. Add SQLite Database file
    if (fs.existsSync(config.DB_PATH)) {
      archive.file(config.DB_PATH, { name: 'data/car_spec.sqlite' });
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
