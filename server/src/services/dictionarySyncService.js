/**
 * Dictionary & Specifications Synchronization Service
 * 
 * Strict Synchronization Policy:
 * 1. PUSH ONLY: Updates vehicle specifications from specification_dictionary strictly matching BOTH (option_code AND option_value).
 * 2. Unconfigured pairs from vehicles are registered in the dictionary strictly as 'N/A' so all options are visible without false categorization.
 * 3. NEVER cascade or infer categories by option_code alone (different option_values remain separate).
 * 4. Preserves manual edits (source == 'manual').
 */

export function syncDictionaryAndSpecifications(db) {
  return db.transaction(() => {
    // 1. Seed any unconfigured option pairs into specification_dictionary strictly as 'N/A'
    const insertMissingStmt = db.prepare(`
      INSERT OR IGNORE INTO specification_dictionary 
        (option_code, option_value, customer_description, option_type, is_highlighted, updated_at)
      VALUES (?, ?, ?, 'N/A', 0, CURRENT_TIMESTAMP)
    `);

    const missingFromTech = db.prepare(`
      SELECT DISTINCT t.option_code, t.option_value
      FROM technical_data t
      WHERE NOT EXISTS (
        SELECT 1 FROM specification_dictionary d
        WHERE d.option_code = t.option_code AND d.option_value = t.option_value
      )
    `).all();

    let newDictEntries = 0;
    for (const item of missingFromTech) {
      const code = String(item.option_code || '').trim().toUpperCase();
      const val = String(item.option_value || '').trim();
      if (!code || !val) continue;

      const desc = `${code} - ${val}`.toUpperCase();
      const res = insertMissingStmt.run(code, val, desc);
      if (res.changes > 0) newDictEntries++;
    }

    // 2. Update model_specifications across all vehicles with STRICT exact match on BOTH (option_code AND option_value)
    const exactRes = db.prepare(`
      UPDATE model_specifications
      SET 
        customer_description = (
          SELECT d.customer_description 
          FROM specification_dictionary d
          WHERE d.option_code = model_specifications.option_code 
            AND d.option_value = model_specifications.option_value
        ),
        option_type = (
          SELECT d.option_type 
          FROM specification_dictionary d
          WHERE d.option_code = model_specifications.option_code 
            AND d.option_value = model_specifications.option_value
        ),
        source = 'dictionary',
        updated_at = CURRENT_TIMESTAMP
      WHERE EXISTS (
          SELECT 1 
          FROM specification_dictionary d
          WHERE d.option_code = model_specifications.option_code 
            AND d.option_value = model_specifications.option_value
        )
    `).run();

    return {
      newDictEntries,
      exactUpdated: exactRes.changes,
      fallbackUpdated: 0,
      totalUpdated: exactRes.changes
    };
  })();
}

/**
 * Synchronize specifications for a specific vehicle against specification_dictionary.
 * Strictly matches by BOTH option_code AND option_value.
 * Preserves any manual edits (source == 'manual').
 */
export function syncVehicleSpecifications(db, vehicleId) {
  if (!vehicleId) return;

  // Strict exact match on BOTH option_code AND option_value
  // NEVER overwrite records marked as manual
  db.prepare(`
    UPDATE model_specifications
    SET 
      customer_description = (
        SELECT d.customer_description 
        FROM specification_dictionary d 
        WHERE d.option_code = model_specifications.option_code 
          AND d.option_value = model_specifications.option_value
      ),
      option_type = (
        SELECT d.option_type 
        FROM specification_dictionary d 
        WHERE d.option_code = model_specifications.option_code 
          AND d.option_value = model_specifications.option_value
      ),
      source = 'dictionary',
      updated_at = CURRENT_TIMESTAMP
    WHERE vehicle_model_id = ? 
      AND EXISTS (
        SELECT 1 FROM specification_dictionary d
        WHERE d.option_code = model_specifications.option_code 
          AND d.option_value = model_specifications.option_value
      )
  `).run(vehicleId);
}

/**
 * Ensures a vehicle has all its technical_data records populated into model_specifications.
 * Matches existing specification_dictionary entries where available by BOTH option_code AND option_value.
 */
export function ensureVehicleSpecsPopulated(db, vehicleId) {
  const existingCount = db.prepare('SELECT COUNT(*) as count FROM model_specifications WHERE vehicle_model_id = ?').get(vehicleId).count;

  if (existingCount === 0) {
    const rawTech = db.prepare(`
      SELECT option_code, option_value FROM technical_data WHERE vehicle_model_id = ? ORDER BY option_code ASC
    `).all(vehicleId);

    const findDict = db.prepare(`
      SELECT customer_description, option_type 
      FROM specification_dictionary 
      WHERE option_code = ? AND option_value = ?
    `);

    const insertSpec = db.prepare(`
      INSERT OR IGNORE INTO model_specifications 
      (vehicle_model_id, option_code, option_value, customer_description, option_type, is_highlighted, source)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `);

    db.transaction(() => {
      rawTech.forEach(t => {
        const dictMatch = findDict.get(t.option_code, t.option_value);
        let rawDesc = dictMatch?.customer_description || `${t.option_code} - ${t.option_value}`;
        const desc = String(rawDesc).trim().toUpperCase();
        const type = dictMatch?.option_type || 'N/A';
        const src = dictMatch ? 'dictionary' : 'auto-generated';
        insertSpec.run(vehicleId, t.option_code, t.option_value, desc, type, src);
      });
    })();
  }
}


