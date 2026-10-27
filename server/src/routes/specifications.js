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

    let sfxQuery = `SELECT DISTINCT sfx_code FROM vehicle_models WHERE sfx_code IS NOT NULL AND sfx_code != ''`;
    const sfxParams = [];
    if (modelYear) {
      sfxQuery += ` AND model_year = ?`;
      sfxParams.push(modelYear);
    }
    if (katashiki) {
      sfxQuery += ` AND katashiki = ?`;
      sfxParams.push(katashiki);
    }
    sfxQuery += ` ORDER BY sfx_code ASC`;
    let sfxCodes = db.prepare(sfxQuery).all(...sfxParams).map(r => r.sfx_code);

    res.json({
      success: true,
      filters: {
        years,
        katashikis,
        sfxCodes,
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Fetch specifications for a specific vehicle by Year + Katashiki + SFX (or vehicleId)
router.get('/', (req, res) => {
  try {
    const db = getDatabase();
    const { vehicleId, modelYear, katashiki, sfxCode } = req.query;

    let vehicle = null;
    if (vehicleId) {
      vehicle = db.prepare('SELECT * FROM vehicle_models WHERE id = ?').get(vehicleId);
    } else if (modelYear && katashiki) {
      let vQuery = `
        SELECT * FROM vehicle_models 
        WHERE model_year = ? AND katashiki = ?
      `;
      const params = [modelYear, katashiki];
      if (sfxCode) {
        vQuery += ` AND (sfx_code = ? OR sfx_code IS NULL)`;
        params.push(sfxCode);
      }
      vQuery += ` LIMIT 1`;
      vehicle = db.prepare(vQuery).get(...params);
    }

    if (!vehicle) {
      return res.status(404).json({
        success: false,
        error: 'No matching vehicle found with the selected Model Year, Katashiki, and SFX.',
      });
    }

    // 1. If not in model_specifications yet, populate from technical_data matching dictionary
    const existingCount = db.prepare('SELECT COUNT(*) as count FROM model_specifications WHERE vehicle_model_id = ?').get(vehicle.id).count;

    if (existingCount === 0) {
      const rawTech = db.prepare(`
        SELECT option_code, option_value FROM technical_data WHERE vehicle_model_id = ? ORDER BY option_code ASC
      `).all(vehicle.id);

      const findDict = db.prepare(`
        SELECT customer_description, option_type 
        FROM specification_dictionary 
        WHERE option_code = ? AND option_value = ?
      `);

      const insertSpec = db.prepare(`
        INSERT OR IGNORE INTO model_specifications 
        (vehicle_model_id, option_code, option_value, customer_description, option_type, source)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      db.transaction(() => {
        rawTech.forEach(t => {
          const dictMatch = findDict.get(t.option_code, t.option_value);
          const desc = dictMatch?.customer_description || `${t.option_code} - ${t.option_value}`;
          const type = dictMatch?.option_type || 'N/A';
          const src = dictMatch ? 'dictionary' : 'auto-generated';
          insertSpec.run(vehicle.id, t.option_code, t.option_value, desc, type, src);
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
        (vehicle_model_id, option_code, option_value, customer_description, option_type, source, updated_at)
      VALUES (?, ?, ?, ?, ?, 'manual', CURRENT_TIMESTAMP)
      ON CONFLICT(vehicle_model_id, option_code, option_value) DO UPDATE SET
        customer_description = excluded.customer_description,
        option_type = excluded.option_type,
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
        AND source != 'manual'
    `);

    const transaction = db.transaction(() => {
      for (const spec of specifications) {
        const optionCode = String(spec.option_code || '').trim();
        const optionValue = String(spec.option_value || '').trim();
        const customerDesc = String(spec.customer_description || `${optionCode} - ${optionValue}`).trim();
        const optionType = spec.option_type || 'N/A';

        if (!optionCode || !optionValue) continue;

        // 1. Update this vehicle's specification (marked as manual)
        updateSpecStmt.run(vehicleId, optionCode, optionValue, customerDesc, optionType);

        // 2. Sync to reusable dictionary by (option_code + option_value)
        if (syncDictionary) {
          upsertDictStmt.run(
            optionCode,
            optionValue,
            customerDesc,
            optionType
          );

          // 3. Immediately propagate to all other vehicles sharing this option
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

    res.json({
      success: true,
      message: `Successfully saved ${specifications.length} specifications for ${vehicle.katashiki || vehicle.material_code} (${vehicle.sfx_code || ''}).`,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
