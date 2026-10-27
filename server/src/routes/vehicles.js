import { Router } from 'express';
import { getDatabase } from '../db/database.js';

const router = Router();

// GET all vehicle models with specs and color count
router.get('/', (req, res) => {
  try {
    const db = getDatabase();
    const { search, modelYear, modelCode } = req.query;

    let query = `
      SELECT 
        v.id,
        v.material_code,
        v.model_code,
        v.model_year,
        v.katashiki,
        v.sfx_code,
        v.car_name,
        v.car_description,
        v.created_at,
        v.updated_at,
        (SELECT COUNT(*) FROM technical_data t WHERE t.vehicle_model_id = v.id) as technical_count,
        (SELECT COUNT(*) FROM model_specifications s WHERE s.vehicle_model_id = v.id) as specs_count,
        (SELECT COUNT(*) FROM vehicle_colors c WHERE c.vehicle_model_id = v.id) as colors_count
      FROM vehicle_models v
      WHERE 1=1
    `;
    const params = [];

    if (search) {
      query += ` AND (
        v.material_code LIKE ? OR 
        v.model_code LIKE ? OR 
        v.katashiki LIKE ? OR 
        v.sfx_code LIKE ? OR
        v.car_name LIKE ? OR
        v.car_description LIKE ?
      )`;
      const s = `%${search}%`;
      params.push(s, s, s, s, s, s);
    }

    if (modelYear) {
      query += ` AND v.model_year = ?`;
      params.push(modelYear);
    }

    if (modelCode) {
      query += ` AND v.model_code = ?`;
      params.push(modelCode);
    }

    query += ` ORDER BY v.katashiki ASC, v.sfx_code ASC, v.model_year DESC`;

    const vehicles = db.prepare(query).all(...params);

    // Calculate completion status
    const result = vehicles.map(v => {
      const completion = v.technical_count > 0 
        ? Math.min(100, Math.round((v.specs_count / v.technical_count) * 100))
        : 0;
      return {
        ...v,
        completion_status: completion,
      };
    });

    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET unique filter options (years, models)
router.get('/filters', (req, res) => {
  try {
    const db = getDatabase();
    const years = db.prepare(`SELECT DISTINCT model_year FROM vehicle_models ORDER BY model_year DESC`).all().map(r => r.model_year);
    const models = db.prepare(`SELECT DISTINCT model_code FROM vehicle_models ORDER BY model_code ASC`).all().map(r => r.model_code);

    res.json({ success: true, filters: { years, models } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET single vehicle by ID with associated details
router.get('/:id', (req, res) => {
  try {
    const db = getDatabase();
    const vehicle = db.prepare(`
      SELECT * FROM vehicle_models WHERE id = ?
    `).get(req.params.id);

    if (!vehicle) {
      return res.status(404).json({ success: false, error: 'Vehicle not found' });
    }

    const technicalCount = db.prepare(`SELECT COUNT(*) as c FROM technical_data WHERE vehicle_model_id = ?`).get(vehicle.id).c;
    const specsCount = db.prepare(`SELECT COUNT(*) as c FROM model_specifications WHERE vehicle_model_id = ?`).get(vehicle.id).c;
    const colors = db.prepare(`
      SELECT id, color_name, image_path, display_order 
      FROM vehicle_color_variants 
      WHERE vehicle_model_id = ?
      ORDER BY display_order ASC
    `).all(vehicle.id);

    res.json({
      success: true,
      data: {
        ...vehicle,
        technical_count: technicalCount,
        specs_count: specsCount,
        colors,
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT update vehicle metadata
router.put('/:id', (req, res) => {
  try {
    const db = getDatabase();
    const { material_code, model_code, model_year, katashiki, sfx_code, car_name, car_description } = req.body;

    if (!material_code || !model_code || !model_year) {
      return res.status(400).json({ success: false, error: 'Material Code, Model Code, and Model Year are required.' });
    }

    const updateStmt = db.prepare(`
      UPDATE vehicle_models
      SET 
        material_code = ?, 
        model_code = ?, 
        model_year = ?, 
        katashiki = ?, 
        sfx_code = ?, 
        car_name = ?, 
        car_description = ?, 
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    updateStmt.run(
      material_code,
      model_code,
      model_year,
      katashiki || null,
      sfx_code || null,
      car_name !== undefined ? car_name : null,
      car_description !== undefined ? car_description : null,
      req.params.id
    );
    res.json({ success: true, message: 'Vehicle updated successfully' });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      return res.status(409).json({ success: false, error: 'A vehicle with this exact variant combination already exists.' });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

// PATCH quick update for Car Name and Car Description directly from table row
router.patch('/:id/car-details', (req, res) => {
  try {
    const db = getDatabase();
    const { car_name, car_description } = req.body;

    db.prepare(`
      UPDATE vehicle_models
      SET 
        car_name = ?, 
        car_description = ?, 
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      car_name !== undefined ? car_name : null,
      car_description !== undefined ? car_description : null,
      req.params.id
    );

    const updated = db.prepare('SELECT * FROM vehicle_models WHERE id = ?').get(req.params.id);
    res.json({ success: true, message: 'Car details saved successfully', vehicle: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE vehicle
router.delete('/:id', (req, res) => {
  try {
    const db = getDatabase();
    db.prepare('DELETE FROM vehicle_models WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'Vehicle deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
