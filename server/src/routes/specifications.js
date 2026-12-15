import { Router } from 'express';
import { getDatabase } from '../db/database.js';
import { authenticateToken, requireWrite, requireDelete } from '../middleware/auth.js';
import { syncVehicleSpecifications, ensureVehicleSpecsPopulated } from '../services/dictionarySyncService.js';

const router = Router();

// Protect all specification endpoints with authentication
router.use(authenticateToken);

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

    const updateByIdStmt = db.prepare(`
      UPDATE model_specifications
      SET 
        customer_description = ?,
        option_type = ?,
        is_highlighted = ?,
        source = 'manual',
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND vehicle_model_id = ?
    `);

    const insertOrUpdateSpecStmt = db.prepare(`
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
    `);

    const transaction = db.transaction(() => {
      for (const spec of specifications) {
        const optionCode = String(spec.option_code || '').trim();
        const optionValue = String(spec.option_value || '').trim();
        const customerDesc = String(spec.customer_description || `${optionCode} - ${optionValue}`).trim().toUpperCase();
        const optionType = spec.option_type || 'N/A';
        const highlighted = spec.is_highlighted ? 1 : 0;

        if (!optionCode || !optionValue) continue;

        // 1. Update this vehicle's specification by Primary Key if ID is present; otherwise by (vehicle, code, value)
        if (spec.id) {
          const res = updateByIdStmt.run(customerDesc, optionType, highlighted, spec.id, vehicleId);
          if (res.changes === 0) {
            insertOrUpdateSpecStmt.run(vehicleId, optionCode, optionValue, customerDesc, optionType, highlighted);
          }
        } else {
          insertOrUpdateSpecStmt.run(vehicleId, optionCode, optionValue, customerDesc, optionType, highlighted);
        }

        // 2. Sync to reusable dictionary strictly by (option_code + option_value)
        if (syncDictionary) {
          upsertDictStmt.run(
            optionCode,
            optionValue,
            customerDesc,
            optionType
          );

          // 3. Propagate strictly matching (option_code + option_value) to other vehicles where source != 'manual'
          propagateOtherVehiclesStmt.run(
            customerDesc,
            optionType,
            optionCode,
            optionValue,
            vehicleId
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
      // 1. Update this vehicle's specification by Primary Key
      db.prepare(`
        UPDATE model_specifications
        SET customer_description = ?, option_type = ?, is_highlighted = ?, source = 'manual', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(desc, type, highlighted, id);

      // 2. Sync to reusable specification_dictionary strictly by (option_code + option_value)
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

        // 3. Propagate strictly matching (option_code + option_value) to other vehicles
        db.prepare(`
          UPDATE model_specifications
          SET customer_description = ?, option_type = ?, source = 'dictionary', updated_at = CURRENT_TIMESTAMP
          WHERE option_code = ? AND option_value = ? AND vehicle_model_id != ?
        `).run(desc, type, spec.option_code, spec.option_value, spec.vehicle_model_id);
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

// 3c. Add a new specification option to a vehicle directly
router.post('/add', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { vehicleId, option_code, option_value, customer_description, option_type = 'N/A', is_highlighted = 0, syncDictionary = true } = req.body;

    if (!vehicleId || !option_code || !option_value) {
      return res.status(400).json({ success: false, error: 'Vehicle ID, Option Code, and Option Value are required.' });
    }

    const optCode = String(option_code).trim().toUpperCase();
    const optVal = String(option_value).trim();
    const desc = customer_description && String(customer_description).trim()
      ? String(customer_description).trim().toUpperCase()
      : `${optCode} - ${optVal}`.toUpperCase();
    const type = option_type || 'N/A';
    const highlighted = is_highlighted ? 1 : 0;

    const stmt = db.prepare(`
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

    stmt.run(vehicleId, optCode, optVal, desc, type, highlighted);

    // Also insert or ignore into technical_data marked as MANUAL to distinguish from Excel BATCH imports
    db.prepare(`
      INSERT OR IGNORE INTO technical_data (vehicle_model_id, option_code, option_value, import_batch_id)
      VALUES (?, ?, ?, 'MANUAL')
    `).run(vehicleId, optCode, optVal);

    if (syncDictionary) {
      db.prepare(`
        INSERT INTO specification_dictionary
          (option_code, option_value, customer_description, option_type, updated_at)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(option_code, option_value) DO UPDATE SET
          customer_description = excluded.customer_description,
          option_type = excluded.option_type,
          updated_at = CURRENT_TIMESTAMP
      `).run(optCode, optVal, desc, type);
    }

    const saved = db.prepare(`
      SELECT * FROM model_specifications 
      WHERE vehicle_model_id = ? AND option_code = ? AND option_value = ?
    `).get(vehicleId, optCode, optVal);

    if (req.emitChange) {
      req.emitChange('specifications', 'create', { vehicleId, item: saved });
    }

    res.json({
      success: true,
      message: `Option ${optCode} - ${optVal} saved to vehicle and dictionary.`,
      item: saved
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3d. List all unique manually added options saved across vehicles
router.get('/manual-options', (req, res) => {
  try {
    const db = getDatabase();
    const rows = db.prepare(`
      SELECT
        m.option_code,
        m.option_value,
        m.customer_description,
        m.option_type,
        m.is_highlighted,
        m.updated_at,
        v.katashiki,
        v.sfx,
        v.model_year
      FROM model_specifications m
      JOIN technical_data t
        ON t.vehicle_model_id = m.vehicle_model_id
       AND t.option_code = m.option_code
       AND t.option_value = m.option_value
      LEFT JOIN vehicle_models v
        ON v.id = m.vehicle_model_id
      WHERE t.import_batch_id IS NULL OR t.import_batch_id = 'MANUAL'
      ORDER BY m.updated_at DESC, m.id DESC
    `).all();

    const uniqueMap = new Map();
    for (const row of rows) {
      const code = String(row.option_code || '').trim().toUpperCase();
      const val = String(row.option_value || '').trim();
      if (!code || !val) continue;
      const key = `${code}:::${val}`;

      const kat = String(row.katashiki || '').trim();
      const sfx = String(row.sfx || '').trim();
      const carLabel = kat && sfx
        ? `${kat} [SFX: ${sfx}]`
        : (kat || (sfx ? `SFX: ${sfx}` : ''));
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, {
          key,
          option_code: code,
          option_value: val,
          customer_description: String(row.customer_description || `${code} - ${val}`).trim().toUpperCase(),
          option_type: row.option_type || 'N/A',
          is_highlighted: row.is_highlighted ? 1 : 0,
          updated_at: row.updated_at,
          source_cars: carLabel ? [carLabel] : [],
        });
      } else if (carLabel) {
        const entry = uniqueMap.get(key);
        if (!entry.source_cars.includes(carLabel)) {
          entry.source_cars.push(carLabel);
        }
      }
    }

    const items = Array.from(uniqueMap.values()).sort((a, b) =>
      a.option_code.localeCompare(b.option_code) || a.option_value.localeCompare(b.option_value)
    );

    res.json({ success: true, items });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3e. Apply selected manual options to a target vehicle
router.post('/apply-manual', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { vehicleId, options, syncDictionary = false } = req.body;

    if (!vehicleId) {
      return res.status(400).json({ success: false, error: 'Vehicle ID is required.' });
    }
    if (!Array.isArray(options) || options.length === 0) {
      return res.status(400).json({ success: false, error: 'Please select at least one manual option to apply.' });
    }

    const vehicle = db.prepare('SELECT * FROM vehicle_models WHERE id = ?').get(vehicleId);
    if (!vehicle) {
      return res.status(404).json({ success: false, error: 'Vehicle not found.' });
    }

    const upsertSpecStmt = db.prepare(`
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

    const insertTechStmt = db.prepare(`
      INSERT OR IGNORE INTO technical_data (vehicle_model_id, option_code, option_value, import_batch_id)
      VALUES (?, ?, ?, 'MANUAL')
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

    const selectSpecStmt = db.prepare(`
      SELECT * FROM model_specifications 
      WHERE vehicle_model_id = ? AND option_code = ? AND option_value = ?
    `);

    const savedItems = [];
    db.transaction(() => {
      for (const opt of options) {
        const optCode = String(opt.option_code || '').trim().toUpperCase();
        const optVal = String(opt.option_value || '').trim();
        if (!optCode || !optVal) continue;

        const desc = opt.customer_description && String(opt.customer_description).trim()
          ? String(opt.customer_description).trim().toUpperCase()
          : `${optCode} - ${optVal}`.toUpperCase();
        const type = opt.option_type || 'N/A';
        const highlighted = opt.is_highlighted ? 1 : 0;

        upsertSpecStmt.run(vehicleId, optCode, optVal, desc, type, highlighted);
        insertTechStmt.run(vehicleId, optCode, optVal);

        if (syncDictionary) {
          upsertDictStmt.run(optCode, optVal, desc, type);
        }

        const saved = selectSpecStmt.get(vehicleId, optCode, optVal);
        if (saved) savedItems.push(saved);
      }
    })();

    if (req.emitChange) {
      req.emitChange('specifications', 'create', { vehicleId, count: savedItems.length });
    }

    res.json({
      success: true,
      appliedCount: savedItems.length,
      items: savedItems,
      message: `Applied ${savedItems.length} manual option(s) to ${vehicle.car_name || vehicle.katashiki}.`,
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
      req.emitChange('specifications', 'update', { count: updates.length });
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
