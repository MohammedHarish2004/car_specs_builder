import { getDatabase } from './database.js';

const db = getDatabase();
db.pragma('foreign_keys = OFF');

const migrate = db.transaction(() => {
  // 1. model_specifications
  db.prepare(`
    CREATE TABLE IF NOT EXISTS model_specifications_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_model_id INTEGER NOT NULL REFERENCES vehicle_models(id) ON DELETE CASCADE,
      option_code TEXT NOT NULL,
      option_value TEXT NOT NULL,
      customer_description TEXT NOT NULL,
      option_type TEXT NOT NULL CHECK(option_type IN ('Exterior', 'Interior', 'Safety', 'Audio', 'Technical', 'N/A')) DEFAULT 'N/A',
      source TEXT DEFAULT 'dictionary',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(vehicle_model_id, option_code, option_value)
    )
  `).run();

  db.prepare(`INSERT INTO model_specifications_new SELECT * FROM model_specifications`).run();
  db.prepare(`DROP TABLE model_specifications`).run();
  db.prepare(`ALTER TABLE model_specifications_new RENAME TO model_specifications`).run();
  db.prepare(`CREATE INDEX IF NOT EXISTS idx_model_specs_vehicle ON model_specifications(vehicle_model_id)`).run();

  // 2. specification_dictionary
  db.prepare(`
    CREATE TABLE IF NOT EXISTS specification_dictionary_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      option_code TEXT NOT NULL,
      option_value TEXT NOT NULL,
      customer_description TEXT NOT NULL,
      option_type TEXT NOT NULL CHECK(option_type IN ('Exterior', 'Interior', 'Safety', 'Audio', 'Technical', 'N/A')) DEFAULT 'N/A',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(option_code, option_value)
    )
  `).run();

  db.prepare(`INSERT INTO specification_dictionary_new SELECT * FROM specification_dictionary`).run();
  db.prepare(`DROP TABLE specification_dictionary`).run();
  db.prepare(`ALTER TABLE specification_dictionary_new RENAME TO specification_dictionary`).run();
  db.prepare(`CREATE INDEX IF NOT EXISTS idx_dictionary_code_val ON specification_dictionary(option_code, option_value)`).run();
});

migrate();
db.pragma('foreign_keys = ON');

console.log('Successfully updated CHECK constraints to include Safety in SQLite!');
process.exit(0);
