import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Root data and uploads directories (configurable for future Electron integration)
const ROOT_DIR = path.resolve(__dirname, '../../');
const DATA_DIR = process.env.APP_DATA_DIR || path.join(ROOT_DIR, 'data');
const UPLOADS_DIR = process.env.APP_UPLOADS_DIR || path.join(ROOT_DIR, 'uploads');
const COLOR_IMAGES_DIR = UPLOADS_DIR; // Car images stored directly in uploads

// Ensure directories exist
[DATA_DIR, UPLOADS_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

export const config = {
  PORT: process.env.PORT || 5000,
  ROOT_DIR,
  DATA_DIR,
  DB_PATH: path.join(DATA_DIR, 'car_spec.sqlite'),
  UPLOADS_DIR,
  COLOR_IMAGES_DIR,
  JWT_SECRET: process.env.JWT_SECRET || 'arabia-one-enterprise-car-spec-builder-secure-jwt-key-2026',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
};
