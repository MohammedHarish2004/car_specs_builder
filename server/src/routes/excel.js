import { Router } from 'express';
import multer from 'multer';
import { ExcelService } from '../services/excelService.js';
import { getDatabase } from '../db/database.js';

const router = Router();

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

    res.json({
      success: true,
      data: importResult,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
