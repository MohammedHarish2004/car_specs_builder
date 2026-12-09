import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let db = null;

export function getDatabase() {
  if (!config.isConfigured || !config.DB_PATH) {
    return null;
  }
  if (!db) {
    const parentDir = path.dirname(config.DB_PATH);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }

    db = new Database(config.DB_PATH);
    
    // Performance and integrity settings
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

    initSchema(db);
  }
  return db;
}

export function closeDatabase() {
  if (db) {
    try {
      console.log('[Database] Checkpointing WAL (TRUNCATE) and closing database...');
      try {
        db.pragma('wal_checkpoint(TRUNCATE)');
      } catch (cpErr) {
        console.warn('[Database] WAL checkpoint warning:', cpErr.message);
      }
      db.close();
      console.log('[Database] Database cleanly closed.');
    } catch (e) {
      console.error('[Database] Error closing database:', e);
    } finally {
      db = null;
    }
  }
}

export function reconnectDatabase() {
  closeDatabase();
  return getDatabase();
}

// Synchronous exit safety hook
process.on('exit', () => {
  closeDatabase();
});

export function initSchema(databaseInstance = null) {
  const targetDb = databaseInstance || getDatabase();
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  // Check if sfx and material_no columns exist in vehicle_models and add if missing
  try {
    const tableInfo = targetDb.prepare("PRAGMA table_info(vehicle_models)").all();
    if (tableInfo.length > 0) {
      const hasSfx = tableInfo.some(c => c.name === 'sfx');
      if (!hasSfx) {
        targetDb.exec("ALTER TABLE vehicle_models ADD COLUMN sfx TEXT DEFAULT '';");
        targetDb.exec("CREATE INDEX IF NOT EXISTS idx_vehicle_models_sfx ON vehicle_models(sfx);");
      }
      const hasMaterialNo = tableInfo.some(c => c.name === 'material_no');
      if (!hasMaterialNo) {
        targetDb.exec("ALTER TABLE vehicle_models ADD COLUMN material_no TEXT DEFAULT '';");
        targetDb.exec("CREATE INDEX IF NOT EXISTS idx_vehicle_models_material_no ON vehicle_models(material_no);");
      }
    }
  } catch (e) {
    // Table may not exist yet; schema.sql will create it
  }

  // Drop legacy history tables to save database storage
  try {
    targetDb.exec(`
      DROP TABLE IF EXISTS pdf_generation_history;
      DROP TABLE IF EXISTS import_history;
    `);
  } catch (e) {
    // Ignore
  }

    // Execute schema definitions
    targetDb.exec(schemaSql);

    // Enforce unique non-empty Material Code (case-insensitive) when no legacy duplicates exist
    try {
      targetDb.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS uq_vehicle_models_material_no
        ON vehicle_models(UPPER(TRIM(material_no)))
        WHERE material_no IS NOT NULL AND TRIM(material_no) != '';
      `);
    } catch (e) {
      // Existing database may contain legacy duplicate material codes; route/import validation prevents new duplicates
    }

    // Ensure is_highlighted column exists in specification_dictionary and model_specifications
    try {
      const dictInfo = targetDb.prepare("PRAGMA table_info(specification_dictionary)").all();
      if (dictInfo.length > 0 && !dictInfo.some(c => c.name === 'is_highlighted')) {
        targetDb.exec("ALTER TABLE specification_dictionary ADD COLUMN is_highlighted INTEGER DEFAULT 0;");
      }
      const specInfo = targetDb.prepare("PRAGMA table_info(model_specifications)").all();
      if (specInfo.length > 0 && !specInfo.some(c => c.name === 'is_highlighted')) {
        targetDb.exec("ALTER TABLE model_specifications ADD COLUMN is_highlighted INTEGER DEFAULT 0;");
      }
    } catch (e) {
      // Ignore
    }

  // Guarantee all customer descriptions in specs and dictionary are strictly UPPERCASE
  try {
    targetDb.exec(`
      UPDATE model_specifications 
      SET customer_description = UPPER(customer_description) 
      WHERE customer_description IS NOT NULL AND customer_description != UPPER(customer_description);

      UPDATE specification_dictionary 
      SET customer_description = UPPER(customer_description) 
      WHERE customer_description IS NOT NULL AND customer_description != UPPER(customer_description);
    `);
  } catch (e) {
    // Ignore if tables do not exist yet
  }

  // Seed primary admin user if no admin exists
  try {
    const adminUser = targetDb.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
    if (!adminUser) {
      const defaultAdminHash = bcrypt.hashSync('admin123', 10);
      targetDb.prepare(`
        INSERT INTO users (username, password_hash, role)
        VALUES ('admin', ?, 'admin')
        ON CONFLICT(username) DO UPDATE SET
          password_hash = excluded.password_hash,
          role = 'admin',
          updated_at = CURRENT_TIMESTAMP
      `).run(defaultAdminHash);
      console.log('Seeded primary admin user: admin / admin123');
    }
  } catch (userSeedErr) {
    console.error('Error seeding default admin user:', userSeedErr.message);
  }
}

export default getDatabase;
