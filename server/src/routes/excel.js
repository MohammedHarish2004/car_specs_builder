import { Router } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { ExcelService } from '../services/excelService.js';
import { getDatabase } from '../db/database.js';
import { authenticateToken, requireWrite } from '../middleware/auth.js';

const router = Router();

// 1. Download Sample Excel Template (Public access so browser direct downloads work reliably)
router.get('/template', (req, res) => {
  try {
    const data = [
      ['Code', 'Value 1', 'Value 2', 'Value 3'],
      ['Model', 'CAMRY', 'CAMRY', 'CAMRY'],
      ['Katashiki', 'AXVA80L-AEZGBV', 'AXVA80L-AEZGBV', 'AXVA80L-AEZNBV'],
      ['SFX ORDER', 'CM', 'CS', 'CL'],
      ['Model Year', '2026', '2026', '2026'],
      ['ENGINE', '2.5L 4-CYLINDER DOHC 16V', '2.5L 4-CYLINDER SPORT TUNED', '2.5L 4-CYLINDER DOHC 16V'],
      ['TRANSMISSION', '8-SPEED AUTOMATIC ECT-I', '8-SPEED SPORT DIRECT SHIFT', '8-SPEED AUTOMATIC ECT-I'],
      ['BRAKES', '4-WHEEL POWER DISC BRAKES', 'SPORT VENTILATED POWER DISC', '4-WHEEL POWER DISC BRAKES'],
      ['WHEELS', '17-INCH ALLOY WHEELS', '19-INCH SPORT GLOSS BLACK ALLOY', '16-INCH STEEL WHEELS WITH CAPS'],
      ['TYRES', '215/55R17 ALL SEASON', '235/40R19 SPORT RADIAL', '205/65R16 ALL SEASON'],
      ['HEADLAMPS', 'BI-LED AUTOMATIC HEADLAMPS', 'SMOKED SPORT BI-LED HEADLAMPS', 'LED LOW BEAM HEADLAMPS'],
      ['SUNROOF', 'TILT & SLIDE POWER SUNROOF', 'PANORAMIC GLASS ROOF WITH POWER SLIDE', 'NONE'],
      ['UPHOLSTERY', 'PREMIUM EMBOSSED FABRIC SEATS', 'SPORT RED-ACCENTED LEATHER SEATS', 'COMFORT FABRIC SEATS'],
      ['AIR CONDITIONING', 'DUAL ZONE AUTOMATIC CLIMATE CONTROL', 'DUAL ZONE AUTOMATIC WITH REAR VENTS', 'MANUAL AIR CONDITIONING'],
      ['AUDIO', '8-INCH TOUCHSCREEN DISPLAY AUDIO', '9-INCH JBL PREMIUM AUDIO 9 SPEAKERS', '7-INCH DISPLAY AUDIO 6 SPEAKERS'],
      ['SAFETY SENSE', 'TOYOTA SAFETY SENSE 3.0 (TSS)', 'TOYOTA SAFETY SENSE 3.0 WITH BSM', 'STANDARD SAFETY PACKAGE'],
      ['CRUISE CONTROL', 'DYNAMIC RADAR CRUISE CONTROL', 'FULL-SPEED RANGE DYNAMIC RADAR CRUISE', 'STANDARD CRUISE CONTROL'],
      ['AIRBAGS', '8 SRS AIRBAGS SYSTEM', '10 SRS DUAL STAGE AIRBAGS', '6 SRS AIRBAGS SYSTEM'],
      ['PARKING SENSORS', 'FRONT & REAR PARKING SENSORS', 'FRONT & REAR WITH REVERSE CAMERA GUIDE', 'REAR PARKING SENSORS ONLY'],
      ['SMART ENTRY', 'SMART KEY SYSTEM WITH PUSH BUTTON START', 'SMART KEY WITH SPORT START BUTTON', 'KEYLESS ENTRY SYSTEM'],
    ];

    const ws = XLSX.utils.aoa_to_sheet(data);

    // Set column widths for comfortable Excel viewing
    ws['!cols'] = [
      { wch: 22 }, // Option Code
      { wch: 42 }, // Value 1
      { wch: 42 }, // Value 2
      { wch: 42 }, // Value 3
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Camry_2026_Matrix');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="Moto_Spec_Car_Spec_Template.xlsx"');
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.end(buffer);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// All subsequent Excel endpoints require user authentication
router.use(authenticateToken);

// 2. Export Multi-Vehicle Specifications Matrix (Infinite vehicle limit, round-trip compatible with matrix import)
router.post('/export-matrix', (req, res) => {
  try {
    const rawIds = req.body?.vehicleIds ?? (req.query?.vehicleIds ? String(req.query.vehicleIds).split(',') : []);
    const vehicleIds = (Array.isArray(rawIds) ? rawIds : [rawIds])
      .map(id => parseInt(id, 10))
      .filter(id => !isNaN(id) && id > 0);

    if (vehicleIds.length === 0) {
      return res.status(400).json({ success: false, error: 'At least one vehicle must be selected for Excel export.' });
    }

    const { buffer, filename, vehiclesCount, optionsCount } = ExcelService.exportMatrixWorkbook(vehicleIds);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.end(buffer);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Also support GET for direct download links if ever needed
router.get('/export-matrix', (req, res) => {
  try {
    const rawIds = req.query?.vehicleIds ? String(req.query.vehicleIds).split(',') : [];
    const vehicleIds = rawIds.map(id => parseInt(id, 10)).filter(id => !isNaN(id) && id > 0);

    if (vehicleIds.length === 0) {
      return res.status(400).json({ success: false, error: 'At least one vehicle must be selected for Excel export.' });
    }

    const { buffer, filename } = ExcelService.exportMatrixWorkbook(vehicleIds);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.end(buffer);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Excel importing and previews require Write privileges (Admin & Marketing only)
router.use(requireWrite);

// Configure Multer for Excel file uploads in memory for fast processing
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB max
  fileFilter: (req, file, cb) => {
    const validMimes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'application/octet-stream',
    ];
    const isXlsxOrXls = file.originalname.match(/\.(xlsx|xls)$/i);
    if (isXlsxOrXls) {
      cb(null, true);
    } else {
      cb(new Error('Only .xlsx and .xls Excel files are supported.'));
    }
  },
});

// 1. Inspect & Preview Workbook Sheets
router.post('/preview', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'Please select an Excel file to upload.' });
    }

    const inspected = ExcelService.inspectWorkbook(req.file.buffer);
    res.json({
      success: true,
      filename: req.file.originalname,
      fileSize: req.file.size,
      data: inspected,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 2. Validate extracted records with user's column mapping
router.post('/validate', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No file received.' });
    }

    const sheetName = req.body.sheetName;
    const mapping = typeof req.body.mapping === 'string' ? JSON.parse(req.body.mapping) : req.body.mapping;

    if (!sheetName) {
      return res.status(400).json({ success: false, error: 'Worksheet name is required.' });
    }
    if (!mapping) {
      return res.status(400).json({ success: false, error: 'Column mapping is required.' });
    }

    const validationResult = ExcelService.parseAndValidate(req.file.buffer, sheetName, mapping);
    res.json({
      success: true,
      data: validationResult,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 3. Confirm and Execute Transactional Import
router.post('/import', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No file received.' });
    }

    const sheetName = req.body.sheetName;
    const mapping = typeof req.body.mapping === 'string' ? JSON.parse(req.body.mapping) : req.body.mapping;

    if (!sheetName || !mapping) {
      return res.status(400).json({ success: false, error: 'Worksheet and column mapping are required.' });
    }

    const importResult = ExcelService.executeImport(
      req.file.buffer,
      sheetName,
      mapping,
      req.file.originalname,
      req.file.size
    );

    if (req.emitChange) {
      req.emitChange('excel', 'import', importResult);
      req.emitChange('vehicles', 'create', importResult);
      req.emitChange('specifications', 'create', importResult);
      req.emitChange('dictionary', 'create', importResult);
      req.emitChange('dashboard', 'update');
    }

    res.json({
      success: true,
      data: importResult,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
