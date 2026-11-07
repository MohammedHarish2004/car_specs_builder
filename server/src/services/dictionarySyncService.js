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
    // 1. Gather map of known option_code -> most recently updated non-N/A option_type in dictionary
    const knownCategories = db.prepare(`
      SELECT option_code, option_type 
      FROM specification_dictionary 
      WHERE option_type != 'N/A' AND option_type IS NOT NULL AND option_type != ''
      ORDER BY updated_at ASC
    `).all();
    const categoryMap = new Map();
    for (const r of knownCategories) {
      if (r.option_code) {
        categoryMap.set(r.option_code.trim().toUpperCase(), r.option_type);
      }
    }

    // 2. Insert missing pairs from model_specifications into specification_dictionary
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

      let type = item.option_type && item.option_type !== 'N/A' 
        ? item.option_type 
        : (categoryMap.get(code) || 'N/A');

      const desc = item.customer_description && item.customer_description.trim()
        ? item.customer_description.trim().toUpperCase()
        : `${code} - ${val}`.toUpperCase();

      const res = insertMissingStmt.run(code, val, desc, type);
      if (res.changes > 0) newDictEntries++;
      if (type !== 'N/A' && !categoryMap.has(code)) {
        categoryMap.set(code, type);
      }
    }

    // 3. Also check technical_data for any pairs not yet in dictionary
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

      const type = categoryMap.get(code) || 'N/A';
      const desc = `${code} - ${val}`.toUpperCase();
      const res = insertMissingStmt.run(code, val, desc, type);
      if (res.changes > 0) newDictEntries++;
    }

    // 4. Cascade categories across dictionary rules by option_code
    db.prepare(`
      UPDATE specification_dictionary
      SET 
        option_type = (
          SELECT d2.option_type 
          FROM specification_dictionary d2 
          WHERE d2.option_code = specification_dictionary.option_code 
            AND d2.option_type != 'N/A' 
            AND d2.option_type IS NOT NULL 
            AND d2.option_type != ''
          ORDER BY d2.updated_at DESC 
          LIMIT 1
        ),
        updated_at = CURRENT_TIMESTAMP
      WHERE (option_type = 'N/A' OR option_type IS NULL OR option_type = '')
        AND EXISTS (
          SELECT 1 
          FROM specification_dictionary d2 
          WHERE d2.option_code = specification_dictionary.option_code 
            AND d2.option_type != 'N/A' 
            AND d2.option_type IS NOT NULL
            AND d2.option_type != ''
        )
    `).run();

    // 5. Update model_specifications with exact matches (option_code + option_value)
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

    // 6. Fallback for any model_specifications with option_type = 'N/A' or NULL:
    // inherit category from specification_dictionary by option_code
    const fallbackRes = db.prepare(`
      UPDATE model_specifications
      SET 
        option_type = (
          SELECT d.option_type 
          FROM specification_dictionary d
          WHERE d.option_code = model_specifications.option_code 
            AND d.option_type != 'N/A' 
            AND d.option_type IS NOT NULL
            AND d.option_type != ''
          ORDER BY d.updated_at DESC
          LIMIT 1
        ),
        source = 'dictionary',
        updated_at = CURRENT_TIMESTAMP
      WHERE (option_type = 'N/A' OR option_type IS NULL OR option_type = '')
        AND EXISTS (
          SELECT 1 
          FROM specification_dictionary d
          WHERE d.option_code = model_specifications.option_code 
            AND d.option_type != 'N/A' 
            AND d.option_type IS NOT NULL
            AND d.option_type != ''
        )
    `).run();

    return {
      newDictEntries,
      exactUpdated: exactRes.changes,
      fallbackUpdated: fallbackRes.changes,
      totalUpdated: exactRes.changes + fallbackRes.changes
    };
  })();
}

/**
 * Synchronize specifications for a specific vehicle against specification_dictionary.
 */
export function syncVehicleSpecifications(db, vehicleId) {
  if (!vehicleId) return;

  // 1. Exact match on option_code + option_value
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
      AND (source != 'manual' OR option_type = 'N/A' OR option_type IS NULL OR option_type = '')
      AND EXISTS (
        SELECT 1 FROM specification_dictionary d
        WHERE d.option_code = model_specifications.option_code 
          AND d.option_value = model_specifications.option_value
      )
  `).run(vehicleId);

  // 2. Category fallback by option_code if option_type is still 'N/A'
  db.prepare(`
    UPDATE model_specifications
    SET 
      option_type = (
        SELECT d.option_type 
        FROM specification_dictionary d
        WHERE d.option_code = model_specifications.option_code 
          AND d.option_type != 'N/A' 
          AND d.option_type IS NOT NULL
          AND d.option_type != ''
        ORDER BY d.updated_at DESC
        LIMIT 1
      ),
      source = 'dictionary',
      updated_at = CURRENT_TIMESTAMP
    WHERE vehicle_model_id = ?
      AND (option_type = 'N/A' OR option_type IS NULL OR option_type = '')
      AND EXISTS (
        SELECT 1 
        FROM specification_dictionary d
        WHERE d.option_code = model_specifications.option_code 
          AND d.option_type != 'N/A' 
          AND d.option_type IS NOT NULL
          AND d.option_type != ''
      )
  `).run(vehicleId);
}

/**
 * Ensures a vehicle has all its technical_data records populated into model_specifications.
 * Matches existing specification_dictionary entries where available.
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

    const findCodeCategory = db.prepare(`
      SELECT option_type 
      FROM specification_dictionary 
      WHERE option_code = ? AND option_type != 'N/A' AND option_type IS NOT NULL AND option_type != ''
      ORDER BY updated_at DESC LIMIT 1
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
        let type = dictMatch?.option_type;
        if (!type || type === 'N/A') {
          const fallback = findCodeCategory.get(t.option_code);
          type = fallback?.option_type || 'N/A';
        }
        const src = dictMatch ? 'dictionary' : 'auto-generated';
        insertSpec.run(vehicleId, t.option_code, t.option_value, desc, type, src);
        insertDict.run(t.option_code, t.option_value, desc, type);
      });
    })();
  }
}


