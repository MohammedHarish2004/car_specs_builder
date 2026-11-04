import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { getDatabase } from '../db/database.js';
import { config } from '../config.js';
import { authenticateToken, requireWrite, requireDelete } from '../middleware/auth.js';

const router = Router();

// Protect all color endpoints with authentication and editor privileges (sales cannot access)
router.use(authenticateToken);
router.use(requireWrite);

// Configure Multer for local color image storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!fs.existsSync(config.COLOR_IMAGES_DIR)) {
      fs.mkdirSync(config.COLOR_IMAGES_DIR, { recursive: true });
    }
    cb(null, config.COLOR_IMAGES_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpeg';
    // Temporary upload name; renamed to Model & Color format in handler
    cb(null, `_upload_tmp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);
  }
});

const fileFilter = (req, file, cb) => {
  const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'];
  if (allowedMimes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid image format. Supported formats: JPEG, PNG, WebP, SVG.'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 25 * 1024 * 1024 } // 25MB max per image
});

// 1. Get all vehicles list with color counts for vehicle selector
router.get('/vehicles', (req, res) => {
  try {
    const db = getDatabase();
    const vehicles = db.prepare(`
      SELECT 
        v.id,
        v.model_year,
        v.katashiki,
        v.sfx,
        v.material_no,
        v.car_name,
        v.car_description,
        (SELECT COUNT(*) FROM vehicle_colors c WHERE c.vehicle_model_id = v.id) as colors_count,
        (
          SELECT COUNT(*) 
          FROM vehicle_color_images i 
          JOIN vehicle_colors c ON c.id = i.vehicle_color_id 
          WHERE c.vehicle_model_id = v.id
        ) as images_count
      FROM vehicle_models v
      ORDER BY v.katashiki ASC, v.model_year DESC
    `).all();

    res.json({
      success: true,
      vehicles
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Get all colors and their images for a vehicle
router.get('/vehicle/:vehicleId', (req, res) => {
  try {
    const db = getDatabase();
    const { vehicleId } = req.params;

    const vehicle = db.prepare('SELECT * FROM vehicle_models WHERE id = ?').get(vehicleId);
    if (!vehicle) {
      return res.status(404).json({ success: false, error: 'Vehicle not found.' });
    }

    const colors = db.prepare(`
      SELECT id, vehicle_model_id, color_name, display_order, created_at, updated_at
      FROM vehicle_colors
      WHERE vehicle_model_id = ?
      ORDER BY display_order ASC, created_at ASC
    `).all(vehicleId);

    const getImagesStmt = db.prepare(`
      SELECT id, vehicle_color_id, image_path, file_name, file_size, mime_type, caption, display_order, created_at
      FROM vehicle_color_images
      WHERE vehicle_color_id = ?
      ORDER BY display_order ASC, created_at ASC
    `);

    const colorsWithImages = colors.map((col) => {
      const images = getImagesStmt.all(col.id);
      return {
        ...col,
        images_count: images.length,
        images
      };
    });

    res.json({
      success: true,
      vehicle,
      colors: colorsWithImages
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Create a new colour for a vehicle model
router.post('/create-color', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { vehicle_model_id, color_name } = req.body;

    if (!vehicle_model_id) {
      return res.status(400).json({ success: false, error: 'Vehicle ID is required.' });
    }
    if (!color_name || !color_name.trim()) {
      return res.status(400).json({ success: false, error: 'Color name is required (e.g. "Blue with Grey", "Grey with Black").' });
    }

    const colorNameTrimmed = color_name.trim();

    // Check if duplicate
    const existing = db.prepare(`
      SELECT id FROM vehicle_colors 
      WHERE vehicle_model_id = ? AND LOWER(color_name) = LOWER(?)
    `).get(vehicle_model_id, colorNameTrimmed);

    if (existing) {
      return res.status(400).json({
        success: false,
        error: `A colour named "${colorNameTrimmed}" already exists for this vehicle model.`
      });
    }

    // Determine next display_order
    const maxRow = db.prepare('SELECT MAX(display_order) as m FROM vehicle_colors WHERE vehicle_model_id = ?').get(vehicle_model_id);
    const nextOrder = (maxRow && maxRow.m !== null) ? maxRow.m + 1 : 0;

    const result = db.prepare(`
      INSERT INTO vehicle_colors (vehicle_model_id, color_name, display_order)
      VALUES (?, ?, ?)
    `).run(vehicle_model_id, colorNameTrimmed, nextOrder);

    const created = db.prepare('SELECT * FROM vehicle_colors WHERE id = ?').get(result.lastInsertRowid);

    if (req.emitChange) {
      req.emitChange('colors', 'create', created);
    }

    res.json({
      success: true,
      message: `Created colour "${colorNameTrimmed}". You can now upload images for this colour.`,
      color: { ...created, images_count: 0, images: [] }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Rename a colour
router.put('/rename-color/:colorId', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { colorId } = req.params;
    const { color_name } = req.body;

    if (!color_name || !color_name.trim()) {
      return res.status(400).json({ success: false, error: 'Colour name is required.' });
    }

    const color = db.prepare('SELECT * FROM vehicle_colors WHERE id = ?').get(colorId);
    if (!color) {
      return res.status(404).json({ success: false, error: 'Colour not found.' });
    }

    const newName = color_name.trim();

    const conflict = db.prepare(`
      SELECT id FROM vehicle_colors 
      WHERE vehicle_model_id = ? AND LOWER(color_name) = LOWER(?) AND id != ?
    `).get(color.vehicle_model_id, newName, colorId);

    if (conflict) {
      return res.status(400).json({ success: false, error: `Colour name "${newName}" is already in use for this vehicle.` });
    }

    db.prepare(`
      UPDATE vehicle_colors 
      SET color_name = ?, updated_at = CURRENT_TIMESTAMP 
      WHERE id = ?
    `).run(newName, colorId);

    // Keep associated image filenames, paths, and captions in sync with new colour name
    try {
      const v = db.prepare('SELECT katashiki, sfx FROM vehicle_models WHERE id = ?').get(color.vehicle_model_id);
      const rawModel = v ? (v.sfx ? `${v.katashiki}_${v.sfx.trim()}` : v.katashiki) : 'MODEL';
      const cleanModel = (rawModel || 'MODEL').trim().replace(/[\\/:*?"<>|]/g, '_');
      const cleanNewColor = newName.replace(/[\\/:*?"<>|]/g, '_');

      const existingImages = db.prepare('SELECT id, file_name, image_path FROM vehicle_color_images WHERE vehicle_color_id = ? ORDER BY display_order ASC, id ASC').all(colorId);
      let imgSeq = 1;
      for (const img of existingImages) {
        const ext = path.extname(img.file_name || img.image_path || '').toLowerCase() || '.jpeg';
        const newFileName = `${cleanModel}_${cleanNewColor}_${imgSeq}${ext}`;
        const oldDiskPath = path.join(config.COLOR_IMAGES_DIR, img.file_name);
        const newDiskPath = path.join(config.COLOR_IMAGES_DIR, newFileName);

        if (fs.existsSync(oldDiskPath)) {
          try { fs.renameSync(oldDiskPath, newDiskPath); } catch (e) {}
        }

        const newPublicPath = `/uploads/${newFileName}`;
        const newCaption = `${newName} ${imgSeq}`;
        db.prepare('UPDATE vehicle_color_images SET file_name = ?, image_path = ?, caption = ? WHERE id = ?').run(
          newFileName,
          newPublicPath,
          newCaption,
          img.id
        );
        imgSeq++;
      }
    } catch (renameErr) {
      console.warn('Notice updating image filenames on color rename:', renameErr.message);
    }

    const updated = db.prepare('SELECT * FROM vehicle_colors WHERE id = ?').get(colorId);

    if (req.emitChange) {
      req.emitChange('colors', 'update', updated);
    }

    res.json({
      success: true,
      message: `Renamed colour to "${newName}".`,
      color: updated
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Delete a colour and all its images
router.delete('/delete-color/:colorId', requireDelete, (req, res) => {
  try {
    const db = getDatabase();
    const { colorId } = req.params;

    const color = db.prepare('SELECT * FROM vehicle_colors WHERE id = ?').get(colorId);
    if (!color) {
      return res.status(404).json({ success: false, error: 'Colour not found.' });
    }

    // Get all images and unlink files
    const images = db.prepare('SELECT file_name FROM vehicle_color_images WHERE vehicle_color_id = ?').all(colorId);
    for (const img of images) {
      if (img.file_name) {
        const diskPath = path.join(config.COLOR_IMAGES_DIR, img.file_name);
        if (fs.existsSync(diskPath)) {
          try { fs.unlinkSync(diskPath); } catch (e) {}
        }
      }
    }

    // Delete color (cascades to vehicle_color_images in schema)
    db.prepare('DELETE FROM vehicle_color_images WHERE vehicle_color_id = ?').run(colorId);
    db.prepare('DELETE FROM vehicle_colors WHERE id = ?').run(colorId);

    if (req.emitChange) {
      req.emitChange('colors', 'delete', { colorId, color });
    }

    res.json({
      success: true,
      message: `Deleted colour "${color.color_name}" and its associated images.`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Upload multiple images for a selected colour
router.post('/upload-images', requireWrite, upload.array('images', 20), (req, res) => {
  try {
    const db = getDatabase();
    const vehicle_color_id = req.body.vehicle_color_id || req.body.colorId;

    if (!vehicle_color_id) {
      if (req.files) {
        req.files.forEach(f => { try { fs.unlinkSync(f.path); } catch (e) {} });
      }
      return res.status(400).json({ success: false, error: 'Vehicle colour ID is required. Please select a colour first.' });
    }

    const colorInfo = db.prepare(`
      SELECT c.id, c.color_name, c.vehicle_model_id, v.katashiki, v.sfx
      FROM vehicle_colors c
      JOIN vehicle_models v ON v.id = c.vehicle_model_id
      WHERE c.id = ?
    `).get(vehicle_color_id);

    if (!colorInfo) {
      if (req.files) {
        req.files.forEach(f => { try { fs.unlinkSync(f.path); } catch (e) {} });
      }
      return res.status(404).json({ success: false, error: 'Colour not found.' });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, error: 'Please select at least one image file to upload.' });
    }

    // Model Number: Katashiki (plus SFX if present)
    const rawModel = colorInfo.sfx ? `${colorInfo.katashiki}_${colorInfo.sfx.trim()}` : colorInfo.katashiki;
    const cleanModel = (rawModel || 'MODEL').trim().replace(/[\\/:*?"<>|]/g, '_');
    const cleanColor = (colorInfo.color_name || 'COLOR').trim().replace(/[\\/:*?"<>|]/g, '_');

    // Existing images in this color
    const existingInColor = db.prepare(`
      SELECT id, file_name, display_order FROM vehicle_color_images WHERE vehicle_color_id = ? ORDER BY display_order ASC, id ASC
    `).all(vehicle_color_id);

    let currentOrder = existingInColor.length > 0 
      ? Math.max(...existingInColor.map(i => i.display_order || 0)) + 1 
      : 0;

    // Helper to find next sequence number 1, 2, 3...
    let nextSeq = 1;
    const isFilenameTaken = (name) => {
      const existsInDb = db.prepare('SELECT 1 FROM vehicle_color_images WHERE file_name = ?').get(name);
      const existsOnDisk = fs.existsSync(path.join(config.COLOR_IMAGES_DIR, name));
      return Boolean(existsInDb || existsOnDisk);
    };

    const insertStmt = db.prepare(`
      INSERT INTO vehicle_color_images 
        (vehicle_color_id, image_path, file_name, file_size, mime_type, caption, display_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const inserted = [];
    const transaction = db.transaction(() => {
      for (const file of req.files) {
        const ext = path.extname(file.originalname).toLowerCase() || '.jpeg';

        // Format: MODEL NUMBER AND COLOR NAME 1,2,3 (no other things)
        while (isFilenameTaken(`${cleanModel}_${cleanColor}_${nextSeq}${ext}`)) {
          nextSeq++;
        }

        const finalFileName = `${cleanModel}_${cleanColor}_${nextSeq}${ext}`;
        const finalDiskPath = path.join(config.COLOR_IMAGES_DIR, finalFileName);

        // Rename temp file to final clean file
        fs.renameSync(file.path, finalDiskPath);

        const publicPath = `/uploads/${finalFileName}`;
        const finalCaption = `${colorInfo.color_name} ${nextSeq}`;

        const result = insertStmt.run(
          vehicle_color_id,
          publicPath,
          finalFileName,
          file.size,
          file.mimetype,
          finalCaption,
          currentOrder
        );

        inserted.push({
          id: result.lastInsertRowid,
          vehicle_color_id,
          image_path: publicPath,
          file_name: finalFileName,
          file_size: file.size,
          caption: finalCaption,
          display_order: currentOrder
        });

        currentOrder++;
        nextSeq++;
      }
    });

    transaction();

    if (req.emitChange) {
      req.emitChange('colors', 'update', { colorId: vehicle_color_id, images: inserted });
    }

    res.json({
      success: true,
      message: `Uploaded ${inserted.length} image(s) for colour "${colorInfo.color_name}".`,
      images: inserted
    });
  } catch (err) {
    if (req.files) {
      req.files.forEach(f => {
        try { fs.unlinkSync(f.path); } catch (e) {}
      });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7. Delete a single image
router.delete('/image/:imageId', requireDelete, (req, res) => {
  try {
    const db = getDatabase();
    const { imageId } = req.params;

    const img = db.prepare('SELECT * FROM vehicle_color_images WHERE id = ?').get(imageId);
    if (!img) {
      return res.status(404).json({ success: false, error: 'Image not found.' });
    }

    if (img.file_name) {
      const diskPath = path.join(config.COLOR_IMAGES_DIR, img.file_name);
      if (fs.existsSync(diskPath)) {
        try { fs.unlinkSync(diskPath); } catch (e) {}
      }
    }

    db.prepare('DELETE FROM vehicle_color_images WHERE id = ?').run(imageId);

    // Re-index remaining images in this color
    const remaining = db.prepare(`
      SELECT id FROM vehicle_color_images 
      WHERE vehicle_color_id = ? 
      ORDER BY display_order ASC, created_at ASC
    `).all(img.vehicle_color_id);

    const updateOrderStmt = db.prepare('UPDATE vehicle_color_images SET display_order = ? WHERE id = ?');
    db.transaction(() => {
      remaining.forEach((item, idx) => {
        updateOrderStmt.run(idx, item.id);
      });
    })();

    if (req.emitChange) {
      req.emitChange('colors', 'delete', { imageId, colorId: img.vehicle_color_id });
    }

    res.json({
      success: true,
      message: 'Image deleted successfully.'
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 8. Reorder images within a color (Persistent in SQLite)
router.put('/reorder-images', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { vehicle_color_id, orders } = req.body;

    if (!vehicle_color_id) {
      return res.status(400).json({ success: false, error: 'Vehicle color ID is required.' });
    }
    if (!Array.isArray(orders)) {
      return res.status(400).json({ success: false, error: 'Orders must be an array of { id, display_order }.' });
    }

    const updateStmt = db.prepare(`
      UPDATE vehicle_color_images 
      SET display_order = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND vehicle_color_id = ?
    `);

    db.transaction(() => {
      orders.forEach((item, index) => {
        const orderVal = item.display_order !== undefined ? Number(item.display_order) : index;
        updateStmt.run(orderVal, item.id, vehicle_color_id);
      });
    })();

    const updatedImages = db.prepare(`
      SELECT * FROM vehicle_color_images 
      WHERE vehicle_color_id = ? 
      ORDER BY display_order ASC
    `).all(vehicle_color_id);

    if (req.emitChange) {
      req.emitChange('colors', 'update', { vehicle_color_id, reorder: true });
    }

    res.json({
      success: true,
      message: 'Image display order updated successfully.',
      images: updatedImages
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 9. Reorder colors for a vehicle model
router.put('/reorder-colors', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { vehicle_model_id, orders } = req.body;

    if (!vehicle_model_id) {
      return res.status(400).json({ success: false, error: 'Vehicle ID is required.' });
    }
    if (!Array.isArray(orders)) {
      return res.status(400).json({ success: false, error: 'Orders must be an array of { id, display_order }.' });
    }

    const updateStmt = db.prepare(`
      UPDATE vehicle_colors 
      SET display_order = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND vehicle_model_id = ?
    `);

    db.transaction(() => {
      orders.forEach((item, index) => {
        const orderVal = item.display_order !== undefined ? Number(item.display_order) : index;
        updateStmt.run(orderVal, item.id, vehicle_model_id);
      });
    })();

    if (req.emitChange) {
      req.emitChange('colors', 'update', { vehicle_model_id, reorderColors: true });
    }

    res.json({
      success: true,
      message: 'Colour sequence updated successfully.'
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
