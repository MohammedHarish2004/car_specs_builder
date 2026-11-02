import { Router } from 'express';
import { getDatabase } from '../db/database.js';
import { authenticateToken } from '../middleware/auth.js';

const router = Router();

router.use(authenticateToken);

router.get('/stats', (req, res) => {
  try {
    const db = getDatabase();

    const vehicleCount = db.prepare('SELECT COUNT(*) as count FROM vehicle_models').get().count;
    const specCount = db.prepare('SELECT COUNT(*) as count FROM model_specifications').get().count;
    const dictCount = db.prepare('SELECT COUNT(*) as count FROM specification_dictionary').get().count;
    let colorCount = 0;
    try {
      colorCount = db.prepare('SELECT COUNT(*) as count FROM vehicle_color_images').get().count;
    } catch (e) {
      colorCount = 0;
    }

    res.json({
      success: true,
      stats: {
        totalVehicles: vehicleCount,
        totalSpecifications: specCount,
        totalDictionaryEntries: dictCount,
        totalColorImages: colorCount,
        totalImports: 0,
        totalPdfs: 0,
      },
      recentImports: [],
      recentPdfs: [],
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
