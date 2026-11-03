import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { config, setStorageConfig, loadStorageConfig } from '../config.js';
import { reconnectDatabase } from '../db/database.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';

const router = Router();

/**
 * GET /api/setup/status
 * Check if the application storage locations have been configured yet.
 * Public endpoint (called on initial app load before login).
 */
router.get('/status', (req, res) => {
  try {
    const projectDataFile = path.join(config.ROOT_DIR, 'data', 'car_spec.sqlite');
    const projectUploadsDir = path.join(config.ROOT_DIR, 'uploads');

    const hasExistingData = fs.existsSync(projectDataFile);
    let existingImagesCount = 0;

    if (fs.existsSync(projectUploadsDir)) {
      try {
        existingImagesCount = fs.readdirSync(projectUploadsDir).filter(
          (f) => !f.startsWith('.') && fs.statSync(path.join(projectUploadsDir, f)).isFile()
        ).length;
      } catch (e) {}
    }

    // Determine clean suggested base directory (NO "data" subfolder)
    const isWindows = process.platform === 'win32';
    let suggestedBaseDir = isWindows ? 'C:\\ArabiaOne' : path.join(process.env.HOME || '/var', 'arabia-one');
    if (isWindows && !fs.existsSync('C:\\') && fs.existsSync('D:\\')) {
      suggestedBaseDir = 'D:\\ArabiaOne';
    }

    const defaultDataDir = suggestedBaseDir;
    const defaultUploadsDir = path.join(suggestedBaseDir, 'uploads');

    res.json({
      success: true,
      configured: config.isConfigured,
      config: config.isConfigured
        ? {
            baseDir: config.BASE_DIR || config.DATA_DIR,
            dataDir: config.DATA_DIR,
            dbPath: config.DB_PATH,
            uploadsDir: config.UPLOADS_DIR,
          }
        : null,
      hasExistingData,
      existingImagesCount,
      defaultSuggestions: {
        baseDir: suggestedBaseDir,
        dataDir: defaultDataDir,
        dbPath: path.join(defaultDataDir, 'car_spec.sqlite'),
        uploadsDir: defaultUploadsDir,
      },
    });
  } catch (err) {
    console.error('Setup status check error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/setup/browse-folder
 * Disabled: folder selection is performed via native Electron dialog on installation.
 */
router.post('/browse-folder', (req, res) => {
  return res.status(403).json({ success: false, error: 'Browse dialog from web UI is disabled.' });
});

/**
 * POST /api/setup/initialize
 * Configure storage: database is placed directly in the folder (no "data" subfolder),
 * and uploads folder is placed in uploads/ beside it.
 */
router.post('/initialize', (req, res) => {
  try {
    let { baseDir, dataDir, uploadsDir, copyExisting = true } = req.body;

    // Support either baseDir (e.g. C:\Arab) or dataDir
    const targetBaseDir = (baseDir || dataDir || '').trim();
    if (!targetBaseDir) {
      return res.status(400).json({ success: false, error: 'Storage folder path is required.' });
    }

    const resolvedDataDir = path.resolve(targetBaseDir);
    const resolvedUploadsDir = uploadsDir && uploadsDir.trim()
      ? path.resolve(uploadsDir.trim())
      : path.join(resolvedDataDir, 'uploads');

    // 1. Create target directories if they don't exist
    if (!fs.existsSync(resolvedDataDir)) {
      fs.mkdirSync(resolvedDataDir, { recursive: true });
    }
    if (!fs.existsSync(resolvedUploadsDir)) {
      fs.mkdirSync(resolvedUploadsDir, { recursive: true });
    }

    // 2. Transfer existing project files if requested
    if (copyExisting) {
      const projectDataFile = path.join(config.ROOT_DIR, 'data', 'car_spec.sqlite');
      const targetDataFile = path.join(resolvedDataDir, 'car_spec.sqlite');

      if (fs.existsSync(projectDataFile) && !fs.existsSync(targetDataFile)) {
        try {
          fs.copyFileSync(projectDataFile, targetDataFile);
          if (fs.existsSync(`${projectDataFile}-wal`)) {
            try { fs.copyFileSync(`${projectDataFile}-wal`, `${targetDataFile}-wal`); } catch (e) {}
          }
          if (fs.existsSync(`${projectDataFile}-shm`)) {
            try { fs.copyFileSync(`${projectDataFile}-shm`, `${targetDataFile}-shm`); } catch (e) {}
          }
          console.log(`[Setup] Transferred existing database to: ${targetDataFile}`);
        } catch (copyErr) {
          console.error('[Setup] Error transferring database file:', copyErr);
        }
      }

      const projectUploadsDir = path.join(config.ROOT_DIR, 'uploads');
      if (fs.existsSync(projectUploadsDir)) {
        try {
          const files = fs.readdirSync(projectUploadsDir);
          for (const file of files) {
            if (file.startsWith('.')) continue;
            const src = path.join(projectUploadsDir, file);
            const dest = path.join(resolvedUploadsDir, file);
            if (fs.statSync(src).isFile() && !fs.existsSync(dest)) {
              fs.copyFileSync(src, dest);
            }
          }
          console.log(`[Setup] Transferred existing uploaded images to: ${resolvedUploadsDir}`);
        } catch (copyErr) {
          console.error('[Setup] Error transferring uploads:', copyErr);
        }
      }
    }

    // 3. Save configuration
    const savedConfig = setStorageConfig({
      dataDir: resolvedDataDir,
      uploadsDir: resolvedUploadsDir,
    });

    // 4. Initialize database connection and schema
    reconnectDatabase();

    res.json({
      success: true,
      message: 'Storage locations successfully configured.',
      config: savedConfig,
    });
  } catch (err) {
    console.error('Setup initialization failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * PUT /api/setup/update
 * Permanently locked: storage location cannot be changed after initial setup.
 */
router.put('/update', authenticateToken, requireAdmin, (req, res) => {
  return res.status(403).json({
    success: false,
    error: 'Storage location is permanently locked and cannot be changed after initial setup.',
  });
});

export default router;
