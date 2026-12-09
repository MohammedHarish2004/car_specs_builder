import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { getDatabase } from '../db/database.js';
import { config } from '../config.js';
import { authenticateToken, requireWrite, requireDelete } from '../middleware/auth.js';

const router = Router();

// Protect all vehicle endpoints with authentication
router.use(authenticateToken);

// GET all vehicle models with specs and color count with backend pagination
router.get('/', (req, res) => {
  try {
    const db = getDatabase();
    const { search, modelYear, sfx, baseModel, katashiki, hasMaterialNo, page = 1, limit = 25, offset } = req.query;

    let baseQuery = `
      FROM vehicle_models v
      WHERE 1=1
    `;
    const params = [];

    const isSales = req.user && req.user.role === 'sales';

    if (isSales || hasMaterialNo === 'true' || hasMaterialNo === '1') {
      baseQuery += ` AND v.material_no IS NOT NULL AND TRIM(v.material_no) != ''`;
    }

    if (search && search.trim()) {
      baseQuery += ` AND (
        v.katashiki LIKE ? OR 
        v.sfx LIKE ? OR 
        v.material_no LIKE ? OR 
        v.car_name LIKE ? OR 
        v.car_description LIKE ?
      )`;
      const s = `%${search.trim()}%`;
      params.push(s, s, s, s, s);
    }

    if (modelYear) {
      baseQuery += ` AND v.model_year = ?`;
      params.push(modelYear);
    }

    if (baseModel) {
      baseQuery += ` AND (v.katashiki LIKE ? OR v.katashiki = ?)`;
      params.push(`${baseModel}-%`, baseModel);
    }

    if (katashiki) {
      baseQuery += ` AND v.katashiki = ?`;
      params.push(katashiki);
    }

    if (sfx) {
      baseQuery += ` AND v.sfx = ?`;
      params.push(sfx);
    }

    // 1. Count total matching rows
    const countSql = `SELECT COUNT(*) as total ${baseQuery}`;
    const { total } = db.prepare(countSql).get(...params);

    // 2. Pagination calculation
    const isAll = limit === 'all' || limit === '-1';
    const limitNum = isAll ? -1 : Math.max(1, parseInt(limit, 10) || 25);
    const pageNum = isAll ? 1 : Math.max(1, parseInt(page, 10) || 1);
    const totalPages = isAll ? 1 : Math.max(1, Math.ceil(total / limitNum));
    const validPage = Math.min(pageNum, totalPages);
    const offsetNum = offset !== undefined ? Math.max(0, parseInt(offset, 10) || 0) : (isAll ? 0 : (validPage - 1) * limitNum);

    // 3. Query paginated records
    let selectQuery = `
      SELECT 
        v.id,
        v.model_year,
        v.katashiki,
        v.sfx,
        v.material_no,
        v.car_name,
        v.car_description,
        v.created_at,
        v.updated_at,
        (SELECT COUNT(*) FROM technical_data t WHERE t.vehicle_model_id = v.id) as technical_count,
        (SELECT COUNT(*) FROM model_specifications s WHERE s.vehicle_model_id = v.id) as specs_count,
        (SELECT COUNT(*) FROM vehicle_colors c WHERE c.vehicle_model_id = v.id) as colors_count
      ${baseQuery}
      ORDER BY v.katashiki ASC, v.sfx ASC, v.model_year DESC
    `;

    const queryParams = [...params];
    if (!isAll) {
      selectQuery += ` LIMIT ? OFFSET ?`;
      queryParams.push(limitNum, offsetNum);
    }

    const vehicles = db.prepare(selectQuery).all(...queryParams);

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

    res.json({
      success: true,
      data: result,
      total,
      page: isAll ? 1 : validPage,
      limit: isAll ? 'all' : limitNum,
      totalPages
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET unique filter options (years, katashikis, baseModels, sfxList, vehicleModels)
router.get('/filters', (req, res) => {
  try {
    const db = getDatabase();
    const isSales = req.user && req.user.role === 'sales';
    const matFilter = isSales ? ` AND material_no IS NOT NULL AND TRIM(material_no) != ''` : '';

    const years = db.prepare(`SELECT DISTINCT model_year FROM vehicle_models WHERE 1=1 ${matFilter} ORDER BY model_year DESC`).all().map(r => r.model_year);
    const katashikis = db.prepare(`SELECT DISTINCT katashiki FROM vehicle_models WHERE katashiki IS NOT NULL AND katashiki != '' ${matFilter} ORDER BY katashiki ASC`).all().map(r => r.katashiki);
    const sfxList = db.prepare(`SELECT DISTINCT TRIM(sfx) as sfx FROM vehicle_models WHERE sfx IS NOT NULL AND TRIM(sfx) != '' ${matFilter} ORDER BY sfx ASC`).all().map(r => r.sfx);

    // Extract unique base model prefixes (e.g. GGN225L from GGN225L-DTTHKV)
    const baseModels = Array.from(new Set(
      katashikis.map(k => k.includes('-') ? k.split('-')[0].trim() : k.trim())
    )).filter(Boolean).sort();

    // Full list of vehicle variants for reactive cascading filters on the client
    const vehicleModels = db.prepare(`
      SELECT id, katashiki, sfx, material_no, model_year, car_name 
      FROM vehicle_models 
      WHERE 1=1 ${matFilter}
      ORDER BY katashiki ASC, sfx ASC
    `).all().map(v => ({
      ...v,
      base_model: v.katashiki && v.katashiki.includes('-') ? v.katashiki.split('-')[0].trim() : (v.katashiki || '').trim(),
      sfx: (v.sfx || '').trim(),
      material_no: (v.material_no || '').trim()
    }));

    res.json({
      success: true,
      filters: {
        years,
        katashikis,
        baseModels,
        sfxList,
        models: katashikis,
        vehicleModels
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET single vehicle by ID with associated details
router.get('/:id', (req, res) => {
  try {
    const db = getDatabase();
    const isSales = req.user && req.user.role === 'sales';
    const vehicle = db.prepare(`
      SELECT * FROM vehicle_models WHERE id = ?
    `).get(req.params.id);

    if (!vehicle || (isSales && (!vehicle.material_no || !vehicle.material_no.trim()))) {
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

// Shared check ensuring non-empty Material Codes are strictly unique across vehicles
function findDuplicateMaterialVehicle(db, materialNo, excludeVehicleId = null) {
  const trimmed = String(materialNo || '').trim();
  if (!trimmed) return null;

  if (excludeVehicleId !== null && excludeVehicleId !== undefined) {
    return db.prepare(`
      SELECT id, model_year, katashiki, sfx, material_no, car_name
      FROM vehicle_models
      WHERE UPPER(TRIM(material_no)) = UPPER(?) AND id != ?
      LIMIT 1
    `).get(trimmed, excludeVehicleId);
  }

  return db.prepare(`
    SELECT id, model_year, katashiki, sfx, material_no, car_name
    FROM vehicle_models
    WHERE UPPER(TRIM(material_no)) = UPPER(?)
    LIMIT 1
  `).get(trimmed);
}

function formatDuplicateMaterialError(materialNo, dupVehicle) {
  const vehicleLabel = [
    dupVehicle.katashiki || dupVehicle.car_name || `ID ${dupVehicle.id}`,
    dupVehicle.sfx ? `[${dupVehicle.sfx}]` : '',
    dupVehicle.model_year ? `(Year ${dupVehicle.model_year})` : '',
  ].filter(Boolean).join(' ');
  return `Material Code "${materialNo}" is already assigned to another vehicle (${vehicleLabel}). Duplicate Material Codes are not allowed.`;
}

// PUT update vehicle metadata
router.put('/:id', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { model_year, katashiki, sfx, material_no, car_name, car_description } = req.body;

    if (!model_year || !katashiki) {
      return res.status(400).json({ success: false, error: 'Model Year and Katashiki (Model) are required.' });
    }

    const trimmedMaterial = material_no !== undefined ? String(material_no).trim() : '';
    if (trimmedMaterial) {
      const dup = findDuplicateMaterialVehicle(db, trimmedMaterial, req.params.id);
      if (dup) {
        return res.status(409).json({
          success: false,
          error: formatDuplicateMaterialError(trimmedMaterial, dup),
        });
      }
    }

    const updateStmt = db.prepare(`
      UPDATE vehicle_models
      SET 
        model_year = ?, 
        katashiki = ?, 
        sfx = ?,
        material_no = ?,
        car_name = ?, 
        car_description = ?, 
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    updateStmt.run(
      model_year,
      katashiki,
      sfx !== undefined ? String(sfx).trim() : '',
      trimmedMaterial,
      car_name !== undefined ? car_name : null,
      car_description !== undefined ? car_description : null,
      req.params.id
    );

    if (req.emitChange) {
      req.emitChange('vehicles', 'update', { id: req.params.id, model_year, katashiki, sfx, material_no: trimmedMaterial, car_name, car_description });
    }

    res.json({ success: true, message: 'Vehicle updated successfully' });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      if (err.message.includes('material_no')) {
        return res.status(409).json({ success: false, error: 'This Material Code is already assigned to another vehicle. Duplicate Material Codes are not allowed.' });
      }
      return res.status(409).json({ success: false, error: 'A vehicle with this exact variant combination (Year + Katashiki + SFX) already exists.' });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

// PATCH quick update for Car Name, Car Description and Material No directly from table row
router.patch('/:id/car-details', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { car_name, car_description, sfx, material_no } = req.body;

    const trimmedMaterial = material_no !== undefined ? String(material_no).trim() : null;
    if (trimmedMaterial) {
      const dup = findDuplicateMaterialVehicle(db, trimmedMaterial, req.params.id);
      if (dup) {
        return res.status(409).json({
          success: false,
          error: formatDuplicateMaterialError(trimmedMaterial, dup),
        });
      }
    }

    db.prepare(`
      UPDATE vehicle_models
      SET 
        car_name = COALESCE(?, car_name), 
        car_description = COALESCE(?, car_description), 
        sfx = COALESCE(?, sfx),
        material_no = COALESCE(?, material_no),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      car_name !== undefined ? car_name : null,
      car_description !== undefined ? car_description : null,
      sfx !== undefined ? String(sfx).trim() : null,
      trimmedMaterial,
      req.params.id
    );

    const updated = db.prepare('SELECT * FROM vehicle_models WHERE id = ?').get(req.params.id);

    if (req.emitChange) {
      req.emitChange('vehicles', 'update', updated);
    }

    res.json({ success: true, message: 'Car details saved successfully', vehicle: updated });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed') && err.message.includes('material_no')) {
      return res.status(409).json({ success: false, error: 'This Material Code is already assigned to another vehicle. Duplicate Material Codes are not allowed.' });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE multiple vehicle models in bulk (along with specs, technical data, and color image files)
router.delete('/bulk', requireDelete, (req, res) => {
  try {
    const db = getDatabase();
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, error: 'Array of vehicle IDs is required for bulk deletion.' });
    }

    const placeholders = ids.map(() => '?').join(',');

    // 1. Gather all color image files belonging to these vehicles
    const filesToDelete = new Set();

    try {
      const images = db.prepare(`
        SELECT i.file_name, i.image_path
        FROM vehicle_color_images i
        JOIN vehicle_colors c ON c.id = i.vehicle_color_id
        WHERE c.vehicle_model_id IN (${placeholders})
      `).all(...ids);

      for (const img of images) {
        if (img.file_name) {
          filesToDelete.add(path.join(config.COLOR_IMAGES_DIR, img.file_name));
        }
        if (img.image_path) {
          const cleanRel = img.image_path.replace(/^\/+/, '');
          filesToDelete.add(path.join(config.ROOT_DIR, cleanRel));
          filesToDelete.add(path.join(config.COLOR_IMAGES_DIR, path.basename(img.image_path)));
        }
      }
    } catch (err) {
      console.warn('Notice reading vehicle_color_images for bulk deletion:', err.message);
    }

    try {
      const legacyVariants = db.prepare(`
        SELECT image_path FROM vehicle_color_variants WHERE vehicle_model_id IN (${placeholders})
      `).all(...ids);

      for (const v of legacyVariants) {
        if (v.image_path) {
          const cleanRel = v.image_path.replace(/^\/+/, '');
          filesToDelete.add(path.join(config.ROOT_DIR, cleanRel));
          filesToDelete.add(path.join(config.COLOR_IMAGES_DIR, path.basename(v.image_path)));
        }
      }
    } catch (err) {
      // Table may not exist; ignore
    }

    // 2. Unlink every physical image file from disk
    let deletedFilesCount = 0;
    for (const filePath of filesToDelete) {
      try {
        if (fs.existsSync(filePath)) {
          const stat = fs.statSync(filePath);
          if (stat.isFile()) {
            fs.unlinkSync(filePath);
            deletedFilesCount++;
          }
        }
      } catch (err) {
        console.warn(`Failed to delete vehicle image file ${filePath}:`, err.message);
      }
    }

    // 3. Clean up database records in a single transaction
    const deleteTx = db.transaction(() => {
      try {
        db.prepare(`
          DELETE FROM vehicle_color_images 
          WHERE vehicle_color_id IN (SELECT id FROM vehicle_colors WHERE vehicle_model_id IN (${placeholders}))
        `).run(...ids);
      } catch (e) {}

      try {
        db.prepare(`DELETE FROM vehicle_colors WHERE vehicle_model_id IN (${placeholders})`).run(...ids);
      } catch (e) {}

      try {
        db.prepare(`DELETE FROM vehicle_color_variants WHERE vehicle_model_id IN (${placeholders})`).run(...ids);
      } catch (e) {}

      try {
        db.prepare(`DELETE FROM model_specifications WHERE vehicle_model_id IN (${placeholders})`).run(...ids);
      } catch (e) {}

      try {
        db.prepare(`DELETE FROM technical_data WHERE vehicle_model_id IN (${placeholders})`).run(...ids);
      } catch (e) {}

      db.prepare(`DELETE FROM vehicle_models WHERE id IN (${placeholders})`).run(...ids);
    });

    deleteTx();

    if (req.emitChange) {
      req.emitChange('vehicles', 'delete', { ids });
    }

    res.json({
      success: true,
      message: `Successfully deleted ${ids.length} vehicle model(s) and ${deletedFilesCount} associated image file(s).`,
      deletedCount: ids.length
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE vehicle and all associated color images from disk and database
router.delete('/:id', requireDelete, (req, res) => {
  try {
    const db = getDatabase();
    const vehicleId = req.params.id;

    const vehicle = db.prepare('SELECT * FROM vehicle_models WHERE id = ?').get(vehicleId);
    if (!vehicle) {
      return res.status(404).json({ success: false, error: 'Vehicle model not found.' });
    }

    // 1. Gather all color image files belonging to this vehicle
    const filesToDelete = new Set();

    try {
      const images = db.prepare(`
        SELECT i.file_name, i.image_path
        FROM vehicle_color_images i
        JOIN vehicle_colors c ON c.id = i.vehicle_color_id
        WHERE c.vehicle_model_id = ?
      `).all(vehicleId);

      for (const img of images) {
        if (img.file_name) {
          filesToDelete.add(path.join(config.COLOR_IMAGES_DIR, img.file_name));
        }
        if (img.image_path) {
          const cleanRel = img.image_path.replace(/^\/+/, '');
          filesToDelete.add(path.join(config.ROOT_DIR, cleanRel));
          filesToDelete.add(path.join(config.COLOR_IMAGES_DIR, path.basename(img.image_path)));
        }
      }
    } catch (err) {
      console.warn('Notice reading vehicle_color_images for deletion:', err.message);
    }

    // Also check legacy vehicle_color_variants table if present
    try {
      const legacyVariants = db.prepare(`
        SELECT image_path FROM vehicle_color_variants WHERE vehicle_model_id = ?
      `).all(vehicleId);

      for (const v of legacyVariants) {
        if (v.image_path) {
          const cleanRel = v.image_path.replace(/^\/+/, '');
          filesToDelete.add(path.join(config.ROOT_DIR, cleanRel));
          filesToDelete.add(path.join(config.COLOR_IMAGES_DIR, path.basename(v.image_path)));
        }
      }
    } catch (err) {
      // Table may not exist; ignore
    }

    // 2. Unlink every physical image file from disk
    let deletedFilesCount = 0;
    for (const filePath of filesToDelete) {
      try {
        if (fs.existsSync(filePath)) {
          const stat = fs.statSync(filePath);
          if (stat.isFile()) {
            fs.unlinkSync(filePath);
            deletedFilesCount++;
          }
        }
      } catch (err) {
        console.warn(`Failed to delete vehicle image file ${filePath}:`, err.message);
      }
    }

    // 3. Clean up database records
    const deleteTx = db.transaction(() => {
      try {
        db.prepare(`
          DELETE FROM vehicle_color_images 
          WHERE vehicle_color_id IN (SELECT id FROM vehicle_colors WHERE vehicle_model_id = ?)
        `).run(vehicleId);
      } catch (e) {}

      try {
        db.prepare('DELETE FROM vehicle_colors WHERE vehicle_model_id = ?').run(vehicleId);
      } catch (e) {}

      try {
        db.prepare('DELETE FROM vehicle_color_variants WHERE vehicle_model_id = ?').run(vehicleId);
      } catch (e) {}

      try {
        db.prepare('DELETE FROM model_specifications WHERE vehicle_model_id = ?').run(vehicleId);
      } catch (e) {}

      try {
        db.prepare('DELETE FROM technical_data WHERE vehicle_model_id = ?').run(vehicleId);
      } catch (e) {}

      db.prepare('DELETE FROM vehicle_models WHERE id = ?').run(vehicleId);
    });

    deleteTx();

    if (req.emitChange) {
      req.emitChange('vehicles', 'delete', { id: vehicleId, vehicle });
    }

    res.json({
      success: true,
      message: `Vehicle model and ${deletedFilesCount} associated colour image file(s) permanently deleted.`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
