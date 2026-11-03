import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function startBackend(storagePath, port) {
  if (storagePath) {
    process.env.BASE_STORAGE_PATH = storagePath;
    process.env.APP_DATA_DIR = storagePath;
    process.env.APP_UPLOADS_DIR = path.join(storagePath, 'uploads');
  }
  process.env.ELECTRON_APP = '1';
  const { startBackend: start } = await import('./src/index.js');
  return await start(storagePath, port);
}

export default startBackend;

