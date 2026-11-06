import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Root repository directory
const ROOT_DIR = path.resolve(__dirname, '../../');
const CONFIG_FILE = process.env.STORAGE_CONFIG_PATH || path.join(ROOT_DIR, 'storage-config.json');

/**
 * Load storage configuration from storage-config.json or environment variables.
 * If neither exists, returns configured: false (prompts user on first installation).
 */
export function loadStorageConfig() {
  // 1. Environment variables override
  if (process.env.APP_DATA_DIR && process.env.APP_UPLOADS_DIR) {
    const dataDir = path.resolve(process.env.APP_DATA_DIR);
    const uploadsDir = path.resolve(process.env.APP_UPLOADS_DIR);
    return {
      configured: true,
      dataDir,
      dbPath: path.join(dataDir, 'car_spec.sqlite'),
      uploadsDir,
      source: 'environment',
    };
  }

  // 2. Local storage configuration file
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      const dataDir = parsed.dataDir || parsed.baseDir;
      if (dataDir && parsed.uploadsDir) {
        const resolvedDataDir = path.resolve(dataDir);
        return {
          configured: true,
          baseDir: path.resolve(parsed.baseDir || resolvedDataDir),
          dataDir: resolvedDataDir,
          dbPath: path.resolve(parsed.dbPath || path.join(resolvedDataDir, 'car_spec.sqlite')),
          uploadsDir: path.resolve(parsed.uploadsDir),
          configuredAt: parsed.configuredAt,
          source: 'file',
        };
      }
    } catch (err) {
      console.error('Error reading storage-config.json:', err);
    }
  }

  // 3. Not configured yet (first-time installation)
  return {
    configured: false,
    dataDir: null,
    dbPath: null,
    uploadsDir: null,
    source: null,
  };
}

const storageState = loadStorageConfig();

// If already configured, ensure the target directories exist
if (storageState.configured) {
  [storageState.dataDir, storageState.uploadsDir].forEach((dir) => {
    if (dir && !fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch (e) {
        console.error(`Failed to create directory ${dir}:`, e);
      }
    }
  });
}

export const config = {
  PORT: process.env.PORT || 4000,
  ROOT_DIR,
  CONFIG_FILE,
  isConfigured: storageState.configured,
  DATA_DIR: storageState.dataDir,
  DB_PATH: storageState.dbPath,
  UPLOADS_DIR: storageState.uploadsDir,
  get COLOR_IMAGES_DIR() {
    return this.UPLOADS_DIR;
  },
  JWT_SECRET: process.env.JWT_SECRET || 'moto-spec-enterprise-car-spec-builder-secure-jwt-key-2026',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '30d',
};

/**
 * Persist user-selected storage configuration to storage-config.json
 * and update live config state.
 */
export function setStorageConfig({ dataDir, uploadsDir }) {
  const resolvedDataDir = path.resolve(dataDir);
  const resolvedUploadsDir = path.resolve(uploadsDir);
  const resolvedDbPath = path.join(resolvedDataDir, 'car_spec.sqlite');

  if (!fs.existsSync(resolvedDataDir)) {
    fs.mkdirSync(resolvedDataDir, { recursive: true });
  }
  if (!fs.existsSync(resolvedUploadsDir)) {
    fs.mkdirSync(resolvedUploadsDir, { recursive: true });
  }

  const payload = {
    configured: true,
    configuredAt: new Date().toISOString(),
    baseDir: resolvedDataDir,
    dataDir: resolvedDataDir,
    dbPath: resolvedDbPath,
    uploadsDir: resolvedUploadsDir,
  };

  fs.writeFileSync(CONFIG_FILE, JSON.stringify(payload, null, 2), 'utf8');

  config.isConfigured = true;
  config.BASE_DIR = resolvedDataDir;
  config.DATA_DIR = resolvedDataDir;
  config.DB_PATH = resolvedDbPath;
  config.UPLOADS_DIR = resolvedUploadsDir;

  console.log(`[Storage Config] Updated storage configuration:`);
  console.log(`  Database path: ${resolvedDbPath}`);
  console.log(`  Uploads dir:   ${resolvedUploadsDir}`);

  return payload;
}
