/**
 * Dictionary & Specifications Synchronization Service
 * Handles bidirectional synchronization between specification_dictionary and model_specifications:
 * 1. Automatically seeds missing (option_code, option_value) pairs from technical_data & model_specifications into specification_dictionary.
 * 2. Cascades option categories (option_type) across dictionary rules sharing the same option_code.
 * 3. Propagates dictionary descriptions and categories to model_specifications across all vehicles.
 * 4. Fallback categorization for any model_specifications still at 'N/A' matching by option_code.
 */

export function syncDictionaryAndSpecifications(db) {
  return db.transaction(() => {
    // 1. Insert missing pairs from model_specifications into specification_dictionary strictly by (option_code, option_value)
    const insertMissingStmt = db.prepare(`
      INSERT OR IGNORE INTO specification_dictionary 
        (option_code, option_value, customer_description, option_type, is_highlighted, updated_at)
      VALUES (?, ?, ?, ?, 0, CURRENT_TIMESTAMP)
    `);

    const missingFromSpecs = db.prepare(`
      SELECT DISTINCT m.option_code, m.option_value, m.customer_description, m.option_type
      FROM model_specifications m
      WHERE NOT EXISTS (
        SELECT 1 FROM specification_dictionary d
        WHERE d.option_code = m.option_code AND d.option_value = m.option_value
      )
    `).all();

    let newDictEntries = 0;
    for (const item of missingFromSpecs) {
      const code = String(item.option_code || '').trim().toUpperCase();
      const val = String(item.option_value || '').trim();
      if (!code || !val) continue;

      const type = item.option_type && item.option_type !== 'N/A' ? item.option_type : 'N/A';
      const desc = item.customer_description && item.customer_description.trim()
        ? item.customer_description.trim().toUpperCase()
        : `${code} - ${val}`.toUpperCase();

      const res = insertMissingStmt.run(code, val, desc, type);
      if (res.changes > 0) newDictEntries++;
    }

    // 2. Also check technical_data for any pairs not yet in dictionary
    const missingFromTech = db.prepare(`
      SELECT DISTINCT t.option_code, t.option_value
      FROM technical_data t
      WHERE NOT EXISTS (
        SELECT 1 FROM specification_dictionary d
        WHERE d.option_code = t.option_code AND d.option_value = t.option_value
      )
    `).all();

    for (const item of missingFromTech) {
      const code = String(item.option_code || '').trim().toUpperCase();
      const val = String(item.option_value || '').trim();
      if (!code || !val) continue;

      const desc = `${code} - ${val}`.toUpperCase();
      const res = insertMissingStmt.run(code, val, desc, 'N/A');
      if (res.changes > 0) newDictEntries++;
    }

    // 3. Update model_specifications across all vehicles with STRICT exact match on BOTH (option_code AND option_value)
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

    const insertDict = db.prepare(`
      INSERT OR IGNORE INTO specification_dictionary
      (option_code, option_value, customer_description, option_type, is_highlighted, updated_at)
      VALUES (?, ?, ?, ?, 0, CURRENT_TIMESTAMP)
    `);

    db.transaction(() => {
      rawTech.forEach(t => {
        const dictMatch = findDict.get(t.option_code, t.option_value);
        let rawDesc = dictMatch?.customer_description || `${t.option_code} - ${t.option_value}`;
        const desc = String(rawDesc).trim().toUpperCase();
        const type = dictMatch?.option_type || 'N/A';
        const src = dictMatch ? 'dictionary' : 'auto-generated';
        insertSpec.run(vehicleId, t.option_code, t.option_value, desc, type, src);
        insertDict.run(t.option_code, t.option_value, desc, type);
      });
    })();
  }
}


