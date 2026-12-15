import express from 'express';
import path from 'path';
import fs from 'fs';
import { getDatabase } from '../db/database.js';
import { config } from '../config.js';
import { generateVehicleSpecPdf } from '../services/pdfService.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

// Require authentication for PDF generation and vehicle viewing
router.use(authenticateToken);

/**
 * GET /api/pdf/vehicles
 * Get all vehicles formatted for selection with specs and color counts
 */
router.get('/vehicles', (req, res) => {
  try {
    const db = getDatabase();
    const isSales = req.user && req.user.role === 'sales';
    const matFilter = isSales ? ` WHERE v.material_no IS NOT NULL AND TRIM(v.material_no) != ''` : '';

    const vehicles = db.prepare(`
      SELECT 
        v.id,
        v.katashiki,
        v.sfx,
        v.model_year,
        v.material_no,
        v.car_name,
        v.car_description,
        (SELECT COUNT(*) FROM model_specifications s WHERE s.vehicle_model_id = v.id) as spec_count,
        (SELECT COUNT(*) FROM vehicle_colors c WHERE c.vehicle_model_id = v.id) as color_count,
        (SELECT COUNT(*) FROM vehicle_color_images img 
         JOIN vehicle_colors c ON img.vehicle_color_id = c.id 
         WHERE c.vehicle_model_id = v.id) as total_images
      FROM vehicle_models v
      ${matFilter}
      ORDER BY v.katashiki ASC, v.model_year DESC
    `).all();

    res.json({ success: true, vehicles });
  } catch (err) {
    console.error('Error fetching vehicles for PDF:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/pdf/vehicle/:id
 * Get single vehicle details, its created colors and their images for PDF customization
 */
router.get('/vehicle/:id', (req, res) => {
  try {
    const db = getDatabase();
    const vehicleId = req.params.id;
    const isSales = req.user && req.user.role === 'sales';

    const vehicle = db.prepare(`SELECT * FROM vehicle_models WHERE id = ?`).get(vehicleId);
    if (!vehicle || (isSales && (!vehicle.material_no || !vehicle.material_no.trim()))) {
      return res.status(404).json({ success: false, error: 'Vehicle not found' });
    }

    const colors = db.prepare(`
      SELECT * FROM vehicle_colors
      WHERE vehicle_model_id = ?
      ORDER BY display_order ASC, color_name ASC
    `).all(vehicleId);

    const colorsWithImages = colors.map(col => {
      const images = db.prepare(`
        SELECT id, file_name, image_path, caption, display_order
        FROM vehicle_color_images
        WHERE vehicle_color_id = ?
        ORDER BY display_order ASC
      `).all(col.id);

      return {
        ...col,
        images,
        image_count: images.length,
      };
    });

    const specStats = db.prepare(`
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN option_type = 'Technical' THEN 1 ELSE 0 END) as technical,
        SUM(CASE WHEN option_type = 'Interior' THEN 1 ELSE 0 END) as interior,
        SUM(CASE WHEN option_type = 'Exterior' THEN 1 ELSE 0 END) as exterior,
        SUM(CASE WHEN option_type = 'Safety' THEN 1 ELSE 0 END) as safety,
        SUM(CASE WHEN option_type = 'Audio' THEN 1 ELSE 0 END) as audio,
        SUM(CASE WHEN option_type = 'N/A' OR option_type IS NULL THEN 1 ELSE 0 END) as na
      FROM model_specifications
      WHERE vehicle_model_id = ?
    `).get(vehicleId);

    res.json({
      success: true,
      vehicle,
      colors: colorsWithImages,
      specStats,
    });
  } catch (err) {
    console.error('Error fetching vehicle options for PDF:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/pdf/generate
 * Trigger Puppeteer PDF generation
 */
router.post('/generate', async (req, res) => {
  try {
    const {
      vehicleId,
      carName,
      carDescription,
      includeSpecs = true,
      includeImages = true,
      includeLogo = true,
      imagesPerRow = 3,
      selectedColorId = null,
      selectedColorIds = [],
    } = req.body;

    if (!vehicleId) {
      return res.status(400).json({ success: false, error: 'vehicleId is required' });
    }

    if (!includeSpecs && (!includeImages || (Array.isArray(selectedColorIds) && selectedColorIds.length === 0 && !selectedColorId))) {
      return res.status(400).json({ success: false, error: 'Please select at least Specifications or Colour Images to generate a PDF.' });
    }

    const db = getDatabase();
    const isSales = req.user && req.user.role === 'sales';
    const vehicle = db.prepare('SELECT * FROM vehicle_models WHERE id = ?').get(vehicleId);
    if (!vehicle || (isSales && (!vehicle.material_no || !vehicle.material_no.trim()))) {
      return res.status(403).json({ success: false, error: 'Sales team can only generate PDFs for vehicles with a valid Material Code.' });
    }

    const result = await generateVehicleSpecPdf({
      vehicleId,
      carName,
      carDescription,
      includeSpecs: Boolean(includeSpecs),
      includeImages: Boolean(includeImages),
      includeLogo,
      imagesPerRow: imagesPerRow === 6 || Number(imagesPerRow) === 6 ? 6 : 3,
      selectedColorId,
      selectedColorIds,
    });

    if (req.emitChange) {
      req.emitChange('pdf', 'create', result);
      req.emitChange('dashboard', 'update');
    }

    res.json(result);
  } catch (err) {
    console.error('PDF Generation Failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/pdf/download/:filename
 * Download the generated PDF
 */
router.get('/download/:filename', (req, res) => {
  try {
    let rawFilename = req.params.filename;
    try {
      rawFilename = decodeURIComponent(rawFilename);
    } catch (e) {
      // ignore
    }
    const filename = path.basename(rawFilename);
    const filePath = path.join(config.UPLOADS_DIR, filename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'PDF file not found or has been deleted' });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  } catch (err) {
    console.error('Download PDF error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/pdf/preview/:filename
 * Inline preview for browser or iframe
 */
router.get('/preview/:filename', (req, res) => {
  try {
    let rawFilename = req.params.filename;
    try {
      rawFilename = decodeURIComponent(rawFilename);
    } catch (e) {
      // ignore
    }
    const filename = path.basename(rawFilename);
    const filePath = path.join(config.UPLOADS_DIR, filename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'PDF file not found' });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename.replace(/"/g, '')}"`);
    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  } catch (err) {
    console.error('Preview PDF error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
