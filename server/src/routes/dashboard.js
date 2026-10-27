import { Router } from 'express';
import { getDatabase } from '../db/database.js';

const router = Router();

router.get('/stats', (req, res) => {
  try {
    const db = getDatabase();

    const vehicleCount = db.prepare('SELECT COUNT(*) as count FROM vehicle_models').get().count;
    const specCount = db.prepare('SELECT COUNT(*) as count FROM model_specifications').get().count;
    const dictCount = db.prepare('SELECT COUNT(*) as count FROM specification_dictionary').get().count;
    const colorCount = db.prepare('SELECT COUNT(*) as count FROM vehicle_color_variants').get().count;
    const importCount = db.prepare('SELECT COUNT(*) as count FROM import_history').get().count;
    const pdfCount = db.prepare('SELECT COUNT(*) as count FROM pdf_generation_history').get().count;

    const recentImports = db.prepare(`
      SELECT id, filename, status, total_rows, imported_records, error_count, imported_at
      FROM import_history
      ORDER BY imported_at DESC
      LIMIT 5
    `).all();

    const recentPdfs = db.prepare(`
      SELECT p.id, p.filename, p.file_size, p.included_images, p.created_at,
             v.material_code, v.model_code, v.model_year
      FROM pdf_generation_history p
      LEFT JOIN vehicle_models v ON p.vehicle_model_id = v.id
      ORDER BY p.created_at DESC
      LIMIT 5
    `).all();

    res.json({
      success: true,
      stats: {
        totalVehicles: vehicleCount,
        totalSpecifications: specCount,
        totalDictionaryEntries: dictCount,
        totalColorImages: colorCount,
        totalImports: importCount,
        totalPdfs: pdfCount,
      },
      recentImports,
      recentPdfs,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
