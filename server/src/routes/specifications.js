import { Router } from 'express';
import { getDatabase } from '../db/database.js';
import { authenticateToken, requireWrite, requireDelete } from '../middleware/auth.js';
import { syncVehicleSpecifications } from '../services/dictionarySyncService.js';

const router = Router();

// Protect all specification endpoints with authentication
router.use(authenticateToken);

function ensureVehicleSpecsPopulated(db, vehicleId) {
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

// 1. Get cascading filter options for MSM
router.get('/filters', (req, res) => {
  try {
    const db = getDatabase();
    const { modelYear, katashiki } = req.query;

    const isSales = req.user && req.user.role === 'sales';
    const hasMaterialFilter = isSales || req.query.hasMaterialNo === 'true' || req.query.hasMaterialNo === '1';
    const matFilter = hasMaterialFilter ? ` AND material_no IS NOT NULL AND TRIM(material_no) != ''` : '';

    let years = db.prepare(`SELECT DISTINCT model_year FROM vehicle_models WHERE 1=1 ${matFilter} ORDER BY model_year DESC`).all().map(r => r.model_year);
    
    let kataQuery = `SELECT DISTINCT katashiki FROM vehicle_models WHERE katashiki IS NOT NULL AND katashiki != '' ${matFilter}`;
    const kataParams = [];
    if (modelYear) {
      kataQuery += ` AND model_year = ?`;
      kataParams.push(modelYear);
    }
    kataQuery += ` ORDER BY katashiki ASC`;
    let katashikis = db.prepare(kataQuery).all(...kataParams).map(r => r.katashiki);

    // Also fetch vehicle model details for rich display in dropdown
    let modelsQuery = `
      SELECT id, model_year, katashiki, sfx, material_no, car_name, car_description
      FROM vehicle_models
      WHERE katashiki IS NOT NULL AND katashiki != '' ${matFilter}
    `;
    const mParams = [];
    if (modelYear) {
      modelsQuery += ` AND model_year = ?`;
      mParams.push(modelYear);
    }
    modelsQuery += ` ORDER BY katashiki ASC, sfx ASC`;
    const vehicleModels = db.prepare(modelsQuery).all(...mParams);

    res.json({
      success: true,
      filters: {
        years,
        katashikis,
        vehicleModels,
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Fetch specifications for a specific vehicle by Year + Katashiki (or vehicleId)
router.get('/', (req, res) => {
  try {
    const db = getDatabase();
    const { vehicleId, modelYear, katashiki, sfx } = req.query;
    const isSales = req.user && req.user.role === 'sales';

    let vehicle = null;
    if (vehicleId) {
      vehicle = db.prepare('SELECT * FROM vehicle_models WHERE id = ?').get(vehicleId);
    } else if (modelYear && katashiki) {
      let vQuery = `
        SELECT * FROM vehicle_models 
        WHERE model_year = ? AND katashiki = ?
      `;
      const vParams = [modelYear, katashiki];
      if (sfx) {
        vQuery += ` AND sfx = ?`;
        vParams.push(sfx);
      }
      vQuery += ` LIMIT 1`;
      vehicle = db.prepare(vQuery).get(...vParams);
    }

    if (!vehicle || (isSales && (!vehicle.material_no || !vehicle.material_no.trim()))) {
      return res.status(404).json({
        success: false,
        error: isSales
          ? 'Sales team can only view specifications for vehicles with a valid Material Code.'
          : 'No matching vehicle found with the selected Model Year and Katashiki.',
      });
    }

    // 1. Ensure specifications are populated from technical_data matching dictionary
    ensureVehicleSpecsPopulated(db, vehicle.id);

    // 2. Automatically sync dictionary rules to this vehicle (both exact matches and category fallbacks)
    syncVehicleSpecifications(db, vehicle.id);

    const specifications = db.prepare(`
      SELECT 
        s.id,
        s.option_code,
        s.option_value,
        s.customer_description,
        s.option_type,
        s.is_highlighted,
        s.source,
        s.updated_at
      FROM model_specifications s
      WHERE s.vehicle_model_id = ?
      ORDER BY s.option_code ASC
    `).all(vehicle.id);

    res.json({
      success: true,
      vehicle,
      specifications,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Save edited specifications for vehicle and optionally sync to dictionary
router.post('/save', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { vehicleId, specifications, syncDictionary = true } = req.body;

    if (!vehicleId) {
      return res.status(400).json({ success: false, error: 'Vehicle ID is required.' });
    }
    if (!Array.isArray(specifications)) {
      return res.status(400).json({ success: false, error: 'Specifications must be an array.' });
    }

    const vehicle = db.prepare('SELECT * FROM vehicle_models WHERE id = ?').get(vehicleId);
    if (!vehicle) {
      return res.status(404).json({ success: false, error: 'Vehicle not found.' });
    }

    const updateSpecStmt = db.prepare(`
      INSERT INTO model_specifications 
        (vehicle_model_id, option_code, option_value, customer_description, option_type, is_highlighted, source, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'manual', CURRENT_TIMESTAMP)
      ON CONFLICT(vehicle_model_id, option_code, option_value) DO UPDATE SET
        customer_description = excluded.customer_description,
        option_type = excluded.option_type,
        is_highlighted = excluded.is_highlighted,
        source = 'manual',
        updated_at = CURRENT_TIMESTAMP
    `);

    const upsertDictStmt = db.prepare(`
      INSERT INTO specification_dictionary
        (option_code, option_value, customer_description, option_type, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(option_code, option_value) DO UPDATE SET
        customer_description = excluded.customer_description,
        option_type = excluded.option_type,
        updated_at = CURRENT_TIMESTAMP
    `);

    const propagateOtherVehiclesStmt = db.prepare(`
      UPDATE model_specifications
      SET 
        customer_description = ?,
        option_type = ?,
        source = 'dictionary',
        updated_at = CURRENT_TIMESTAMP
      WHERE option_code = ? 
        AND option_value = ? 
        AND vehicle_model_id != ? 
        AND (source != 'manual' OR option_type = 'N/A' OR option_type IS NULL)
    `);

    const transaction = db.transaction(() => {
      for (const spec of specifications) {
        const optionCode = String(spec.option_code || '').trim();
        const optionValue = String(spec.option_value || '').trim();
        const customerDesc = String(spec.customer_description || `${optionCode} - ${optionValue}`).trim().toUpperCase();
        const optionType = spec.option_type || 'N/A';
        const highlighted = spec.is_highlighted ? 1 : 0;

        if (!optionCode || !optionValue) continue;

        // 1. Update this vehicle's specification (marked as manual, with its own highlight)
        updateSpecStmt.run(vehicleId, optionCode, optionValue, customerDesc, optionType, highlighted);

        // 2. Sync to reusable dictionary by (option_code + option_value) without touching highlights
        if (syncDictionary) {
          upsertDictStmt.run(
            optionCode,
            optionValue,
            customerDesc,
            optionType
          );

          // 3. Immediately propagate description & type to all other vehicles sharing this option
          propagateOtherVehiclesStmt.run(
            customerDesc,
            optionType,
            optionCode,
            optionValue,
            vehicleId
          );

          // 4. If optionType is set to a category, cascade that category across dictionary and vehicles
          if (optionType && optionType !== 'N/A') {
            db.prepare(`
              UPDATE specification_dictionary
              SET option_type = ?, updated_at = CURRENT_TIMESTAMP
              WHERE option_code = ? AND (option_type = 'N/A' OR option_type IS NULL OR option_type = '')
            `).run(optionType, optionCode);

            db.prepare(`
              UPDATE model_specifications
              SET option_type = ?, source = 'dictionary', updated_at = CURRENT_TIMESTAMP
              WHERE option_code = ? AND (option_type = 'N/A' OR option_type IS NULL OR option_type = '')
            `).run(optionType, optionCode);
          }
        }
      }
    });

    transaction();

    if (req.emitChange) {
      req.emitChange('specifications', 'update', { vehicleId, count: specifications.length });
    }

    res.json({
      success: true,
      message: `Successfully saved ${specifications.length} specifications for ${vehicle.car_name || vehicle.katashiki}.`,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3b. Update a single specification option and sync to dictionary immediately
router.put('/:id', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { id } = req.params;
    const { customer_description, option_type, is_highlighted, syncDictionary = true } = req.body;

    const spec = db.prepare('SELECT * FROM model_specifications WHERE id = ?').get(id);
    if (!spec) {
      return res.status(404).json({ success: false, error: 'Specification record not found.' });
    }

    const desc = customer_description !== undefined ? String(customer_description).trim().toUpperCase() : spec.customer_description;
    const type = option_type !== undefined ? option_type : spec.option_type;
    const highlighted = is_highlighted !== undefined ? (is_highlighted ? 1 : 0) : (spec.is_highlighted || 0);

    db.transaction(() => {
      // 1. Update this vehicle's specification
      db.prepare(`
        UPDATE model_specifications
        SET customer_description = ?, option_type = ?, is_highlighted = ?, source = 'manual', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(desc, type, highlighted, id);

      // 2. Sync to reusable specification_dictionary by option_code + option_value (without touching highlights)
      if (syncDictionary) {
        db.prepare(`
          INSERT INTO specification_dictionary
            (option_code, option_value, customer_description, option_type, updated_at)
          VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(option_code, option_value) DO UPDATE SET
            customer_description = excluded.customer_description,
            option_type = excluded.option_type,
            updated_at = CURRENT_TIMESTAMP
        `).run(spec.option_code, spec.option_value, desc, type);

        // 3. Propagate description and type to other vehicles (leaving their vehicle-specific highlights alone)
        db.prepare(`
          UPDATE model_specifications
          SET customer_description = ?, option_type = ?, source = 'dictionary', updated_at = CURRENT_TIMESTAMP
          WHERE option_code = ? AND option_value = ? AND vehicle_model_id != ? AND (source != 'manual' OR option_type = 'N/A' OR option_type IS NULL)
        `).run(desc, type, spec.option_code, spec.option_value, spec.vehicle_model_id);

        // 4. Cascade category if set
        if (type && type !== 'N/A') {
          db.prepare(`
            UPDATE specification_dictionary
            SET option_type = ?, updated_at = CURRENT_TIMESTAMP
            WHERE option_code = ? AND (option_type = 'N/A' OR option_type IS NULL OR option_type = '')
          `).run(type, spec.option_code);

          db.prepare(`
            UPDATE model_specifications
            SET option_type = ?, source = 'dictionary', updated_at = CURRENT_TIMESTAMP
            WHERE option_code = ? AND (option_type = 'N/A' OR option_type IS NULL OR option_type = '')
          `).run(type, spec.option_code);
        }
      }
    })();

    const updated = db.prepare('SELECT * FROM model_specifications WHERE id = ?').get(id);

    if (req.emitChange) {
      req.emitChange('specifications', 'update', updated);
    }

    res.json({
      success: true,
      message: `Updated specification and synced to dictionary.`,
      item: updated
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Bulk delete specification options
router.delete('/bulk', requireDelete, (req, res) => {
  try {
    const db = getDatabase();
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, error: 'Please provide an array of IDs to delete.' });
    }

    const placeholders = ids.map(() => '?').join(',');
    const specs = db.prepare(`SELECT * FROM model_specifications WHERE id IN (${placeholders})`).all(...ids);

    db.transaction(() => {
      for (const s of specs) {
        db.prepare('DELETE FROM model_specifications WHERE id = ?').run(s.id);
        db.prepare(`
          DELETE FROM technical_data 
          WHERE vehicle_model_id = ? AND option_code = ? AND option_value = ?
        `).run(s.vehicle_model_id, s.option_code, s.option_value);
      }
    })();

    if (req.emitChange) {
      req.emitChange('specifications', 'delete', { ids, count: specs.length });
    }

    res.json({
      success: true,
      deletedCount: specs.length,
      message: `Deleted ${specs.length} specification(s).`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Delete a single specification option by ID
router.delete('/:id', requireDelete, (req, res) => {
  try {
    const db = getDatabase();
    const { id } = req.params;

    const spec = db.prepare('SELECT * FROM model_specifications WHERE id = ?').get(id);
    if (!spec) {
      return res.status(404).json({ success: false, error: 'Specification record not found.' });
    }

    db.transaction(() => {
      db.prepare('DELETE FROM model_specifications WHERE id = ?').run(id);
      db.prepare(`
        DELETE FROM technical_data 
        WHERE vehicle_model_id = ? AND option_code = ? AND option_value = ?
      `).run(spec.vehicle_model_id, spec.option_code, spec.option_value);
    })();

    if (req.emitChange) {
      req.emitChange('specifications', 'delete', { id, spec });
    }

    res.json({
      success: true,
      message: `Deleted specification "${spec.option_code} - ${spec.option_value}".`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Compare specifications for 2 to 4 vehicles
router.get('/compare', (req, res) => {
  try {
    const db = getDatabase();
    const { vehicleIds } = req.query;

    if (!vehicleIds) {
      return res.status(400).json({ success: false, error: 'vehicleIds parameter is required.' });
    }

    const ids = String(vehicleIds)
      .split(',')
      .map(id => parseInt(id.trim(), 10))
      .filter(id => !isNaN(id) && id > 0);

    if (ids.length < 2 || ids.length > 4) {
      return res.status(400).json({
        success: false,
        error: `Please select between 2 and 4 vehicles to compare. (Selected: ${ids.length})`
      });
    }

    const placeholders = ids.map(() => '?').join(',');
    const vehicles = db.prepare(`
      SELECT id, model_year, katashiki, sfx, material_no, car_name, car_description
      FROM vehicle_models
      WHERE id IN (${placeholders})
      ORDER BY katashiki ASC, sfx ASC
    `).all(...ids);

    if (vehicles.length < 2) {
      return res.status(404).json({
        success: false,
        error: 'At least 2 valid vehicle records must be found.'
      });
    }

    // Enforce same base model rule (part before '-')
    const baseModels = Array.from(
      new Set(
        vehicles.map((v) =>
          v.katashiki && v.katashiki.includes('-')
            ? v.katashiki.split('-')[0].trim()
            : (v.katashiki || '').trim()
        )
      )
    );

    if (baseModels.length > 1) {
      return res.status(400).json({
        success: false,
        error: `Only vehicles with the same base model (part before '-') can be compared together. Selected models contain different prefixes: ${baseModels.join(', ')}.`
      });
    }

    // Enforce same model year rule
    const modelYears = Array.from(
      new Set(
        vehicles.map((v) => (v.model_year ? String(v.model_year).trim() : ''))
      )
    );

    if (modelYears.length > 1) {
      return res.status(400).json({
        success: false,
        error: `Only vehicles with the same model year can be compared together. Selected vehicles have different model years: ${modelYears.filter(Boolean).join(', ')}.`
      });
    }

    // Ensure all selected vehicles have their specs initialized
    for (const v of vehicles) {
      ensureVehicleSpecsPopulated(db, v.id);
    }

    const specifications = db.prepare(`
      SELECT 
        s.id,
        s.vehicle_model_id,
        s.option_code,
        s.option_value,
        s.customer_description,
        s.option_type,
        s.is_highlighted,
        s.source,
        s.updated_at
      FROM model_specifications s
      WHERE s.vehicle_model_id IN (${placeholders})
      ORDER BY s.option_code ASC, s.vehicle_model_id ASC
    `).all(...ids);

    res.json({
      success: true,
      vehicles,
      specifications
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7. Save batch changes from comparison modal
router.post('/compare/save', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { updates, syncDictionary = true } = req.body;

    if (!Array.isArray(updates) || updates.length === 0) {
      return res.status(400).json({ success: false, error: 'No specification updates provided.' });
    }

    const updateSpecStmt = db.prepare(`
      UPDATE model_specifications
      SET 
        customer_description = ?,
        option_type = ?,
        is_highlighted = ?,
        source = 'manual',
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    const upsertDictStmt = db.prepare(`
      INSERT INTO specification_dictionary
        (option_code, option_value, customer_description, option_type, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(option_code, option_value) DO UPDATE SET
        customer_description = excluded.customer_description,
        option_type = excluded.option_type,
        updated_at = CURRENT_TIMESTAMP
    `);

    const transaction = db.transaction(() => {
      const dictUpdates = new Map();

      for (const item of updates) {
        if (!item.id) continue;
        const desc = String(item.customer_description || '').trim().toUpperCase();
        const type = item.option_type || 'N/A';
        const highlighted = item.is_highlighted ? 1 : 0;

        updateSpecStmt.run(desc, type, highlighted, item.id);

        if (syncDictionary && item.option_code && item.option_value) {
          const dictKey = `${item.option_code}:::${item.option_value}`;
          dictUpdates.set(dictKey, {
            option_code: item.option_code,
            option_value: item.option_value,
            customer_description: desc,
            option_type: type
          });
        }
      }

      if (syncDictionary) {
        for (const dict of dictUpdates.values()) {
          upsertDictStmt.run(
            dict.option_code,
            dict.option_value,
            dict.customer_description,
            dict.option_type
          );
        }
      }
    });

    transaction();

    if (req.emitChange) {
      req.emitChange('specifications', 'update', { vehicleId, count: specifications.length });
    }

    res.json({
      success: true,
      message: `Successfully saved batch updates for ${updates.length} specifications across compared vehicles.`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
