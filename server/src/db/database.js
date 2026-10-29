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

  // Check if sfx column exists in vehicle_models and add if missing
  try {
    const tableInfo = targetDb.prepare("PRAGMA table_info(vehicle_models)").all();
    if (tableInfo.length > 0) {
      const hasSfx = tableInfo.some(c => c.name === 'sfx');
      if (!hasSfx) {
        targetDb.exec("ALTER TABLE vehicle_models ADD COLUMN sfx TEXT DEFAULT '';");
        targetDb.exec("CREATE INDEX IF NOT EXISTS idx_vehicle_models_sfx ON vehicle_models(sfx);");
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
