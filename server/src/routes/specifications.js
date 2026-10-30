import { Router } from 'express';
import { getDatabase } from '../db/database.js';

const router = Router();

// 1. Get cascading filter options for MSM
router.get('/filters', (req, res) => {
  try {
    const db = getDatabase();
    const { modelYear, katashiki } = req.query;

    let years = db.prepare(`SELECT DISTINCT model_year FROM vehicle_models ORDER BY model_year DESC`).all().map(r => r.model_year);
    
    let kataQuery = `SELECT DISTINCT katashiki FROM vehicle_models WHERE katashiki IS NOT NULL AND katashiki != ''`;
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
      WHERE katashiki IS NOT NULL AND katashiki != ''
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

    if (!vehicle) {
      return res.status(404).json({
        success: false,
        error: 'No matching vehicle found with the selected Model Year and Katashiki.',
      });
    }

    // 1. If not in model_specifications yet, populate from technical_data matching dictionary
    const existingCount = db.prepare('SELECT COUNT(*) as count FROM model_specifications WHERE vehicle_model_id = ?').get(vehicle.id).count;

    if (existingCount === 0) {
      const rawTech = db.prepare(`
        SELECT option_code, option_value FROM technical_data WHERE vehicle_model_id = ? ORDER BY option_code ASC
      `).all(vehicle.id);

      const findDict = db.prepare(`
        SELECT customer_description, option_type, is_highlighted 
        FROM specification_dictionary 
        WHERE option_code = ? AND option_value = ?
      `);

      const insertSpec = db.prepare(`
        INSERT OR IGNORE INTO model_specifications 
        (vehicle_model_id, option_code, option_value, customer_description, option_type, is_highlighted, source)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      db.transaction(() => {
        rawTech.forEach(t => {
          const dictMatch = findDict.get(t.option_code, t.option_value);
          const rawDesc = dictMatch?.customer_description || `${t.option_code} - ${t.option_value}`;
          const desc = String(rawDesc).trim().toUpperCase();
          const type = dictMatch?.option_type || 'N/A';
          const highlighted = dictMatch?.is_highlighted || 0;
          const src = dictMatch ? 'dictionary' : 'auto-generated';
          insertSpec.run(vehicle.id, t.option_code, t.option_value, desc, type, highlighted, src);
        });
      })();
    } else {
      // 2. Automatically sync any newly added dictionary rules to this vehicle where source != 'manual'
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
          is_highlighted = (
            SELECT COALESCE(d.is_highlighted, 0)
            FROM specification_dictionary d 
            WHERE d.option_code = model_specifications.option_code 
              AND d.option_value = model_specifications.option_value
          ),
          source = 'dictionary',
          updated_at = CURRENT_TIMESTAMP
        WHERE vehicle_model_id = ? 
          AND source != 'manual'
          AND EXISTS (
            SELECT 1 FROM specification_dictionary d
            WHERE d.option_code = model_specifications.option_code 
              AND d.option_value = model_specifications.option_value
          )
      `).run(vehicle.id);
    }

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
router.post('/save', (req, res) => {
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
        (option_code, option_value, customer_description, option_type, is_highlighted, updated_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(option_code, option_value) DO UPDATE SET
        customer_description = excluded.customer_description,
        option_type = excluded.option_type,
        is_highlighted = excluded.is_highlighted,
        updated_at = CURRENT_TIMESTAMP
    `);

    const propagateOtherVehiclesStmt = db.prepare(`
      UPDATE model_specifications
      SET 
        customer_description = ?,
        option_type = ?,
        is_highlighted = ?,
        source = 'dictionary',
        updated_at = CURRENT_TIMESTAMP
      WHERE option_code = ? 
        AND option_value = ? 
        AND vehicle_model_id != ? 
        AND source != 'manual'
    `);

    const transaction = db.transaction(() => {
      for (const spec of specifications) {
        const optionCode = String(spec.option_code || '').trim();
        const optionValue = String(spec.option_value || '').trim();
        const customerDesc = String(spec.customer_description || `${optionCode} - ${optionValue}`).trim().toUpperCase();
        const optionType = spec.option_type || 'N/A';
        const highlighted = spec.is_highlighted ? 1 : 0;

        if (!optionCode || !optionValue) continue;

        // 1. Update this vehicle's specification (marked as manual)
        updateSpecStmt.run(vehicleId, optionCode, optionValue, customerDesc, optionType, highlighted);

        // 2. Sync to reusable dictionary by (option_code + option_value)
        if (syncDictionary) {
          upsertDictStmt.run(
            optionCode,
            optionValue,
            customerDesc,
            optionType,
            highlighted
          );

          // 3. Immediately propagate to all other vehicles sharing this option
          propagateOtherVehiclesStmt.run(
            customerDesc,
            optionType,
            highlighted,
            optionCode,
            optionValue,
            vehicleId
          );
        }
      }
    });

    transaction();

    res.json({
      success: true,
      message: `Successfully saved ${specifications.length} specifications for ${vehicle.car_name || vehicle.katashiki}.`,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3b. Update a single specification option and sync to dictionary immediately
router.put('/:id', (req, res) => {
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

      // 2. Sync to reusable specification_dictionary by option_code + option_value
      if (syncDictionary) {
        db.prepare(`
          INSERT INTO specification_dictionary
            (option_code, option_value, customer_description, option_type, is_highlighted, updated_at)
          VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(option_code, option_value) DO UPDATE SET
            customer_description = excluded.customer_description,
            option_type = excluded.option_type,
            is_highlighted = excluded.is_highlighted,
            updated_at = CURRENT_TIMESTAMP
        `).run(spec.option_code, spec.option_value, desc, type, highlighted);

        // 3. Propagate to other vehicles
        db.prepare(`
          UPDATE model_specifications
          SET customer_description = ?, option_type = ?, is_highlighted = ?, source = 'dictionary', updated_at = CURRENT_TIMESTAMP
          WHERE option_code = ? AND option_value = ? AND vehicle_model_id != ? AND source != 'manual'
        `).run(desc, type, highlighted, spec.option_code, spec.option_value, spec.vehicle_model_id);
      }
    })();

    const updated = db.prepare('SELECT * FROM model_specifications WHERE id = ?').get(id);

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
router.delete('/bulk', (req, res) => {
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
router.delete('/:id', (req, res) => {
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

    res.json({
      success: true,
      message: `Deleted specification "${spec.option_code} - ${spec.option_value}".`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
