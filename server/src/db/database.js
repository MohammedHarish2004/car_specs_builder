import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from '../config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let db = null;

export function getDatabase() {
  if (!db) {
    db = new Database(config.DB_PATH);
    
    // Performance and integrity settings
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

    initSchema(db);
  }
  return db;
}

export function initSchema(databaseInstance = null) {
  const targetDb = databaseInstance || getDatabase();
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  // Check if legacy columns exist in vehicle_models and migrate
  try {
    const tableInfo = targetDb.prepare("PRAGMA table_info(vehicle_models)").all();
    const hasLegacyCols = tableInfo.some(c => c.name === 'material_code' || c.name === 'model_code' || c.name === 'sfx_code');
    if (hasLegacyCols) {
      targetDb.exec('PRAGMA foreign_keys = OFF;');
      targetDb.exec('DROP INDEX IF EXISTS idx_vehicle_models_material;');
      targetDb.exec('DROP INDEX IF EXISTS idx_vehicle_models_lookup;');
      targetDb.exec(`
        CREATE TABLE IF NOT EXISTS vehicle_models_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          model_year TEXT NOT NULL,
          katashiki TEXT,
          car_name TEXT,
          car_description TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(model_year, katashiki)
        );
        INSERT OR IGNORE INTO vehicle_models_new (id, model_year, katashiki, car_name, car_description, created_at, updated_at)
        SELECT id, model_year, katashiki, car_name, car_description, created_at, updated_at FROM vehicle_models;
        DROP TABLE vehicle_models;
        ALTER TABLE vehicle_models_new RENAME TO vehicle_models;
        CREATE INDEX IF NOT EXISTS idx_vehicle_models_lookup ON vehicle_models(katashiki);
        PRAGMA foreign_keys = ON;
      `);
    }
  } catch (e) {
    console.error('Migration check notice:', e.message);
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
}

export default getDatabase;
