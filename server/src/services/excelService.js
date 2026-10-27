import * as XLSX from 'xlsx';
import { getDatabase } from '../db/database.js';

// Common synonyms for auto-detecting column headers in tabular mode
const COLUMN_SYNONYMS = {
  material_code: ['material code', 'material', 'mat code', 'material_code', 'mat_code', 'part number'],
  model_code: ['model code', 'model', 'model_code', 'modelcode'],
  model_year: ['model year', 'modelyear', 'model_year', 'my', 'year'],
  katashiki: ['katashiki', 'katashiki code', 'frame', 'chassis'],
  sfx_code: ['sfx', 'sfx code', 'sfx order', 'sfx_code', 'suffix', 'spec code'],
  option_code: ['option code', 'option_code', 'opt code', 'feature code', 'code'],
  option_value: ['option value', 'option_value', 'opt value', 'value', 'description value', 'spec value'],
};

// Normalize Year string: "26 MODEL" -> "2026", "27YM" -> "2027", "2026" -> "2026"
export function normalizeModelYear(yearStr, fallbackYear = '2026') {
  if (!yearStr) return fallbackYear;
  const str = String(yearStr).trim();
  const match = str.match(/(\d{2,4})/);
  if (match) {
    const digits = match[1];
    if (digits.length === 2) {
      return `20${digits}`;
    }
    if (digits.length === 4) {
      return digits;
    }
  }
  return fallbackYear;
}

export class ExcelService {
  /**
   * Inspect uploaded workbook: extract sheets, preview raw rows, and auto-detect Matrix vs Tabular layout
   */
  static inspectWorkbook(buffer) {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const sheetNames = workbook.SheetNames;

    if (!sheetNames || sheetNames.length === 0) {
      throw new Error('The uploaded Excel file does not contain any worksheets.');
    }

    const sheetsInfo = sheetNames.map((name) => {
      const sheet = workbook.Sheets[name];
      const rawAoA = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

      // Scan Column A across all rows for key metadata rows
      let modelRowIdx = -1;
      let katashikiRowIdx = -1;
      let sfxRowIdx = -1;
      let yearRowIdx = -1;
      let materialRowIdx = -1;

      for (let r = 0; r < rawAoA.length; r++) {
        const cell0 = String(rawAoA[r]?.[0] || '').trim().toLowerCase();
        if (cell0 === 'model' || cell0 === 'model code') {
          if (modelRowIdx === -1) modelRowIdx = r;
        } else if (cell0 === 'katashiki' || cell0 === 'katashiki code') {
          if (katashikiRowIdx === -1) katashikiRowIdx = r;
        } else if (cell0 === 'sfx order' || cell0 === 'sfx code' || cell0 === 'sfx') {
          if (sfxRowIdx === -1) sfxRowIdx = r;
        } else if (cell0 === 'model year' || cell0 === 'my' || cell0 === 'year') {
          if (yearRowIdx === -1) yearRowIdx = r;
        } else if (cell0 === 'material code' || cell0 === 'material') {
          if (materialRowIdx === -1) materialRowIdx = r;
        }
      }

      // If at least 2 of (Model, Katashiki, SFX, Year) are found in Column A, it's a Matrix sheet!
      const metaCount = [modelRowIdx, katashikiRowIdx, sfxRowIdx, yearRowIdx].filter(idx => idx >= 0).length;
      const firstRowCol0 = String(rawAoA[0]?.[0] || '').trim().toLowerCase();
      const firstRowCol1 = String(rawAoA[0]?.[1] || '').trim().toLowerCase();

      const isMatrix = metaCount >= 2 || (firstRowCol0.includes('option code') && firstRowCol1.includes('option value'));

      if (isMatrix) {
        const totalCols = (rawAoA[0] || []).length;
        const variantColumns = [];

        const metadataRowIndices = new Set(
          [modelRowIdx, katashikiRowIdx, sfxRowIdx, yearRowIdx, materialRowIdx].filter(idx => idx >= 0)
        );

        for (let c = 1; c < totalCols; c++) {
          const colHeader = String(rawAoA[0]?.[c] || '').trim();
          const modelVal = modelRowIdx >= 0 ? String(rawAoA[modelRowIdx]?.[c] || '').trim() : '';
          const kataVal = katashikiRowIdx >= 0 ? String(rawAoA[katashikiRowIdx]?.[c] || '').trim() : '';
          const sfxVal = sfxRowIdx >= 0 ? String(rawAoA[sfxRowIdx]?.[c] || '').trim() : '';
          const rawYear = yearRowIdx >= 0 ? String(rawAoA[yearRowIdx]?.[c] || '').trim() : '';
          const yearVal = normalizeModelYear(rawYear, '2026');

          // Check if this column has ANY non-empty cell in the options rows
          let hasOptionData = false;
          for (let r = 1; r < rawAoA.length; r++) {
            if (metadataRowIndices.has(r)) continue;
            if (String(rawAoA[r]?.[c] || '').trim() !== '') {
              hasOptionData = true;
              break;
            }
          }

          // STRICT CHECK: Column must have metadata AND actual option data
          if ((modelVal || kataVal || sfxVal) && hasOptionData) {
            variantColumns.push({
              colIndex: c,
              colHeader: colHeader || `Option Value ${variantColumns.length + 1}`,
              model: modelVal,
              katashiki: kataVal,
              sfx: sfxVal,
              year: yearVal,
            });
          }
        }

        const previewRows = rawAoA.slice(0, 15).map((row, rIdx) => {
          const obj = { _rowNum: rIdx + 1, Option_Code: String(row[0] || '').trim() };
          variantColumns.forEach(vc => {
            obj[vc.colHeader || `Col_${vc.colIndex}`] = String(row[vc.colIndex] || '').trim();
          });
          return obj;
        });

        return {
          name,
          layoutType: 'matrix',
          totalRows: rawAoA.length,
          totalVariantColumns: variantColumns.length,
          variantColumns,
          matrixConfig: {
            modelRow: modelRowIdx >= 0 ? modelRowIdx + 1 : 2,
            katashikiRow: katashikiRowIdx >= 0 ? katashikiRowIdx + 1 : 3,
            sfxRow: sfxRowIdx >= 0 ? sfxRowIdx + 1 : 4,
            yearRow: yearRowIdx >= 0 ? yearRowIdx + 1 : null,
            materialRow: materialRowIdx >= 0 ? materialRowIdx + 1 : null,
            defaultYear: '2026',
          },
          headers: (rawAoA[0] || []).map((h, i) => String(h || `Column_${i + 1}`).trim()),
          previewRows,
        };
      }

      // Standard Tabular Layout
      let headerRowIndex = 0;
      for (let i = 0; i < Math.min(rawAoA.length, 10); i++) {
        const row = rawAoA[i];
        if (Array.isArray(row) && row.filter(cell => String(cell).trim() !== '').length >= 2) {
          headerRowIndex = i;
          break;
        }
      }

      const headers = (rawAoA[headerRowIndex] || []).map(h => String(h || '').trim());
      const previewRows = rawAoA.slice(headerRowIndex + 1, headerRowIndex + 11).map((row, rIdx) => {
        const obj = { _rowNum: headerRowIndex + 2 + rIdx };
        headers.forEach((h, colIdx) => {
          obj[h || `Col_${colIdx + 1}`] = row[colIdx] !== undefined ? String(row[colIdx]).trim() : '';
        });
        return obj;
      });

      const suggestedMapping = {};
      Object.keys(COLUMN_SYNONYMS).forEach(field => {
        const synonyms = COLUMN_SYNONYMS[field];
        const matchedHeader = headers.find(h => {
          const lower = h.toLowerCase().trim();
          return synonyms.some(syn => lower === syn || lower.includes(syn));
        });
        if (matchedHeader) {
          suggestedMapping[field] = matchedHeader;
        }
      });

      return {
        name,
        layoutType: 'tabular',
        totalRows: Math.max(0, rawAoA.length - headerRowIndex - 1),
        headerRowIndex: headerRowIndex + 1,
        headers,
        suggestedMapping,
        previewRows,
      };
    });

    return {
      sheetNames,
      sheets: sheetsInfo,
    };
  }

  /**
   * Parse records from Matrix layout (Multiple vehicles in columns)
   */
  static parseMatrix(rawAoA, matrixConfig = {}) {
    let modelRowIdx = -1;
    let katashikiRowIdx = -1;
    let sfxRowIdx = -1;
    let yearRowIdx = -1;
    let materialRowIdx = -1;

    // Scan Column A across all rows
    for (let r = 0; r < rawAoA.length; r++) {
      const cell0 = String(rawAoA[r]?.[0] || '').trim().toLowerCase();
      if (cell0 === 'model' || cell0 === 'model code') {
        if (modelRowIdx === -1) modelRowIdx = r;
      } else if (cell0 === 'katashiki' || cell0 === 'katashiki code') {
        if (katashikiRowIdx === -1) katashikiRowIdx = r;
      } else if (cell0 === 'sfx order' || cell0 === 'sfx code' || cell0 === 'sfx') {
        if (sfxRowIdx === -1) sfxRowIdx = r;
      } else if (cell0 === 'model year' || cell0 === 'my' || cell0 === 'year') {
        if (yearRowIdx === -1) yearRowIdx = r;
      } else if (cell0 === 'material code' || cell0 === 'material') {
        if (materialRowIdx === -1) materialRowIdx = r;
      }
    }

    if (matrixConfig.modelRow) modelRowIdx = matrixConfig.modelRow - 1;
    if (matrixConfig.katashikiRow) katashikiRowIdx = matrixConfig.katashikiRow - 1;
    if (matrixConfig.sfxRow) sfxRowIdx = matrixConfig.sfxRow - 1;
    if (matrixConfig.yearRow) yearRowIdx = matrixConfig.yearRow - 1;
    if (matrixConfig.materialRow) materialRowIdx = matrixConfig.materialRow - 1;

    const metadataRowIndices = new Set(
      [modelRowIdx, katashikiRowIdx, sfxRowIdx, yearRowIdx, materialRowIdx].filter(i => i >= 0)
    );

    const fallbackYear = String(matrixConfig.defaultYear || '2026').trim();
    const totalCols = (rawAoA[0] || []).length;
    const variants = [];
    const allRecords = [];
    const errors = [];
    const seenCombos = new Set();
    let duplicateCount = 0;

    // 1. Identify each vehicle variant column
    for (let c = 1; c < totalCols; c++) {
      const colHeader = String(rawAoA[0]?.[c] || '').trim();
      const modelCode = modelRowIdx >= 0 ? String(rawAoA[modelRowIdx]?.[c] || '').trim() : '';
      const katashiki = katashikiRowIdx >= 0 ? String(rawAoA[katashikiRowIdx]?.[c] || '').trim() : '';
      const sfxCode = sfxRowIdx >= 0 ? String(rawAoA[sfxRowIdx]?.[c] || '').trim() : '';
      const rawYear = yearRowIdx >= 0 ? String(rawAoA[yearRowIdx]?.[c] || '').trim() : '';
      const modelYear = normalizeModelYear(rawYear, fallbackYear);

      // Check if this column has ANY non-empty cell in the options rows
      let hasOptionData = false;
      for (let r = 1; r < rawAoA.length; r++) {
        if (metadataRowIndices.has(r)) continue;
        if (String(rawAoA[r]?.[c] || '').trim() !== '') {
          hasOptionData = true;
          break;
        }
      }

      // Strictly require metadata AND actual option data
      if ((!modelCode && !katashiki && !sfxCode) || !hasOptionData) {
        continue;
      }

      let materialCode = materialRowIdx >= 0 ? String(rawAoA[materialRowIdx]?.[c] || '').trim() : '';
      if (!materialCode) {
        materialCode = [modelCode, sfxCode || katashiki].filter(Boolean).join('-');
      }

      variants.push({
        colIndex: c,
        colHeader: colHeader || `Option Value ${variants.length + 1}`,
        materialCode,
        modelCode: modelCode || 'IMV3',
        modelYear,
        katashiki,
        sfxCode,
        optionsCount: 0,
      });
    }

    // 2. Extract technical options (skipping metadata rows and empty rows)
    for (let r = 1; r < rawAoA.length; r++) {
      if (metadataRowIndices.has(r)) continue;

      const optionCode = String(rawAoA[r]?.[0] || '').trim();
      if (!optionCode) continue;

      variants.forEach(variant => {
        const optionValue = String(rawAoA[r]?.[variant.colIndex] || '').trim();
        if (!optionValue) return;

        const uniqueKey = `${variant.materialCode}__${variant.modelCode}__${variant.modelYear}__${variant.katashiki}__${variant.sfxCode}__${optionCode}__${optionValue}`.toUpperCase();

        if (seenCombos.has(uniqueKey)) {
          duplicateCount++;
          return;
        }
        seenCombos.add(uniqueKey);
        variant.optionsCount++;

        allRecords.push({
          rowNum: r + 1,
          variantCol: variant.colHeader,
          materialCode: variant.materialCode,
          modelCode: variant.modelCode,
          modelYear: variant.modelYear,
          katashiki: variant.katashiki,
          sfxCode: variant.sfxCode,
          optionCode,
          optionValue,
        });
      });
    }

    return {
      layoutType: 'matrix',
      totalVariants: variants.length,
      variants,
      totalRows: rawAoA.length,
      validCount: allRecords.length,
      errorCount: errors.length,
      duplicateCount,
      errors,
      preview: allRecords.slice(0, 100),
      allRecords,
    };
  }

  /**
   * Parse rows based on selected worksheet & config (handles Matrix and Tabular)
   */
  static parseAndValidate(buffer, sheetName, mappingOrConfig) {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) {
      throw new Error(`Sheet "${sheetName}" was not found in workbook.`);
    }

    const rawAoA = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    const isMatrix = mappingOrConfig.layoutType === 'matrix' || (!mappingOrConfig.layoutType && this.detectSheetLayout(rawAoA) === 'matrix');

    if (isMatrix) {
      return this.parseMatrix(rawAoA, mappingOrConfig.matrixConfig || mappingOrConfig);
    }

    // Tabular mode fallback
    const rawJson = XLSX.utils.sheet_to_json(sheet, { defval: '' });
    const errors = [];
    const validRecords = [];
    const seenCombos = new Set();
    let duplicateCount = 0;
    const mapping = mappingOrConfig;

    rawJson.forEach((row, index) => {
      const rowNum = index + 2;
      const materialCode = String(row[mapping.material_code] || '').trim();
      const modelCode = String(row[mapping.model_code] || '').trim();
      const modelYear = String(row[mapping.model_year] || '').trim();
      const katashiki = mapping.katashiki ? String(row[mapping.katashiki] || '').trim() : '';
      const sfxCode = mapping.sfx_code ? String(row[mapping.sfx_code] || '').trim() : '';
      const optionCode = String(row[mapping.option_code] || '').trim();
      const optionValue = String(row[mapping.option_value] || '').trim();

      const rowErrors = [];
      if (!materialCode) rowErrors.push('Missing Material Code');
      if (!modelCode) rowErrors.push('Missing Model Code');
      if (!modelYear) rowErrors.push('Missing Model Year');
      if (!optionCode) rowErrors.push('Missing Option Code');
      if (!optionValue) rowErrors.push('Missing Option Value');

      if (rowErrors.length > 0) {
        errors.push({
          row: rowNum,
          materialCode: materialCode || 'N/A',
          optionCode: optionCode || 'N/A',
          optionValue: optionValue || 'N/A',
          issues: rowErrors,
        });
        return;
      }

      const inMemoryKey = `${materialCode}__${modelCode}__${modelYear}__${katashiki}__${sfxCode}__${optionCode}__${optionValue}`.toUpperCase();
      if (seenCombos.has(inMemoryKey)) {
        duplicateCount++;
        return;
      }
      seenCombos.add(inMemoryKey);

      validRecords.push({
        rowNum,
        materialCode,
        modelCode,
        modelYear,
        katashiki,
        sfxCode,
        optionCode,
        optionValue,
      });
    });

    return {
      layoutType: 'tabular',
      totalRows: rawJson.length,
      validCount: validRecords.length,
      errorCount: errors.length,
      duplicateCount,
      errors,
      preview: validRecords.slice(0, 50),
      allRecords: validRecords,
    };
  }

  static detectSheetLayout(rawAoA) {
    if (!rawAoA || rawAoA.length < 3) return 'tabular';
    let foundMetadataRows = 0;
    for (let r = 0; r < Math.min(rawAoA.length, 15); r++) {
      const cellText = String(rawAoA[r]?.[0] || '').trim().toLowerCase();
      if (['model', 'katashiki', 'sfx order', 'sfx code', 'model year'].some(k => cellText.includes(k))) {
        foundMetadataRows++;
      }
    }
    const firstRowHeader = String(rawAoA[0]?.[0] || '').trim().toLowerCase();
    const secondColHeader = String(rawAoA[0]?.[1] || '').trim().toLowerCase();

    return (foundMetadataRows >= 2 || (firstRowHeader.includes('option code') && secondColHeader.includes('option value'))) ? 'matrix' : 'tabular';
  }

  /**
   * Execute verified import transactionally into SQLite database
   */
  static executeImport(buffer, sheetName, mappingOrConfig, filename, fileSize) {
    const db = getDatabase();
    const parsed = this.parseAndValidate(buffer, sheetName, mappingOrConfig);
    const { validCount, errors, allRecords, variants } = parsed;

    if (validCount === 0) {
      db.prepare(`
        INSERT INTO import_history (filename, file_size, status, total_rows, imported_records, error_count, errors_json, worksheet_name)
        VALUES (?, ?, 'FAILED', ?, 0, ?, ?, ?)
      `).run(filename, fileSize, parsed.totalRows, errors.length, JSON.stringify(errors), sheetName);

      throw new Error('No valid records found in the selected sheet to import.');
    }

    const findVehicleStmt = db.prepare(`
      SELECT id FROM vehicle_models 
      WHERE material_code = ? AND model_code = ? AND model_year = ? 
        AND (katashiki = ? OR (katashiki IS NULL AND ? IS NULL))
        AND (sfx_code = ? OR (sfx_code IS NULL AND ? IS NULL))
    `);

    const insertVehicleStmt = db.prepare(`
      INSERT INTO vehicle_models (material_code, model_code, model_year, katashiki, sfx_code)
      VALUES (?, ?, ?, ?, ?)
    `);

    const insertTechnicalDataStmt = db.prepare(`
      INSERT OR IGNORE INTO technical_data (vehicle_model_id, option_code, option_value, import_batch_id)
      VALUES (?, ?, ?, ?)
    `);

    const findDictionaryStmt = db.prepare(`
      SELECT customer_description, option_type 
      FROM specification_dictionary
      WHERE option_code = ? AND option_value = ?
    `);

    const insertModelSpecStmt = db.prepare(`
      INSERT OR IGNORE INTO model_specifications 
      (vehicle_model_id, option_code, option_value, customer_description, option_type, source)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const batchId = `BATCH-${Date.now()}`;
    let importedCount = 0;
    const vehicleCache = new Map();

    const transaction = db.transaction(() => {
      allRecords.forEach((record) => {
        const { materialCode, modelCode, modelYear, katashiki, sfxCode, optionCode, optionValue } = record;

        const vKey = `${materialCode}__${modelCode}__${modelYear}__${katashiki || ''}__${sfxCode || ''}`;
        let vehicleId = vehicleCache.get(vKey);

        if (!vehicleId) {
          const existing = findVehicleStmt.get(
            materialCode, modelCode, modelYear,
            katashiki || null, katashiki || null,
            sfxCode || null, sfxCode || null
          );

          if (existing) {
            vehicleId = existing.id;
          } else {
            const insertResult = insertVehicleStmt.run(
              materialCode, modelCode, modelYear,
              katashiki || null, sfxCode || null
            );
            vehicleId = insertResult.lastInsertRowid;
          }
          vehicleCache.set(vKey, vehicleId);
        }

        // Insert technical raw option
        const techRes = insertTechnicalDataStmt.run(vehicleId, optionCode, optionValue, batchId);
        if (techRes.changes > 0) {
          importedCount++;
        }

        // Auto-match Specification Dictionary by (option_code + option_value)
        const dictMatch = findDictionaryStmt.get(optionCode, optionValue);
        let custDesc = '';
        let optType = 'N/A';
        let source = 'auto-generated';

        if (dictMatch) {
          custDesc = dictMatch.customer_description;
          optType = dictMatch.option_type;
          source = 'dictionary';
        } else {
          // Default concatenated customer description
          custDesc = `${optionCode} - ${optionValue}`;
        }

        insertModelSpecStmt.run(vehicleId, optionCode, optionValue, custDesc, optType, source);
      });

      const status = errors.length > 0 ? (importedCount > 0 ? 'PARTIAL' : 'FAILED') : 'SUCCESS';
      db.prepare(`
        INSERT INTO import_history (filename, file_size, status, total_rows, imported_records, error_count, errors_json, worksheet_name)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(filename, fileSize, status, parsed.totalRows, importedCount, errors.length, JSON.stringify(errors), sheetName);
    });

    transaction();

    return {
      success: true,
      filename,
      batchId,
      importedCount,
      errorCount: errors.length,
      vehiclesAffected: vehicleCache.size,
      status: errors.length > 0 ? (importedCount > 0 ? 'PARTIAL' : 'FAILED') : 'SUCCESS',
      errors: errors.slice(0, 100),
    };
  }

  /**
   * Generate demo Excel file with user's exact 5-variant IMV3 matrix structure
   */
  static generateSampleWorkbook() {
    const wb = XLSX.utils.book_new();

    const matrixData = [
      ['Option Code', 'Option Value 1', 'Option Value 2', 'Option Value 3', 'Option Value 4', 'Option Value 5'],
      ['Model', 'IMV3', 'IMV3', 'IMV3', 'IMV3', 'IMV3'],
      ['Katashiki', 'GGN125L-DTTHKV', 'GGN125L-DTTHKV', 'GGN125L-DTTHKV', 'GGN125L-DTTHKV', 'GGN125L-DTTHKV'],
      ['SFX ORDER', 'G60', 'G6M', 'G6P', 'G6L', 'G6N'],
      ['', '', '', '', '', ''],
      ['SPARE TIRE', 'GROUND TIRE(ALUMI-MLM)', 'GROUND TIRE(STEEL-WHEEL)', 'GROUND TIRE(ALUMI-GR-S)', 'GROUND TIRE(STEEL-WHEEL)', 'GROUND TIRE(ALUMI-MLM)'],
      ['TIRE BRAND', 'UNSPECIFIED', 'UNSPECIFIED', 'UNSPECIFIED', 'UNSPECIFIED', 'UNSPECIFIED'],
      ['POWER WINDOW', 'AUTO UP-DOWN JAM-PROTECTION AT ALL', 'AUTO UP-DOWN JAM-PROTECTION AT ALL', 'AUTO UP-DOWN JAM-PROTECTION AT ALL', 'AUTO UP-DOWN JAM-PROTECTION AT ALL', 'AUTO UP-DOWN JAM-PROTECTION AT ALL'],
      ['TIRE AND DISC WHEEL', '265/60R18 ALUMI MLM', '265/65R17 ALL TERRAIN ALUMI (PU)', '265/65R17 GLOBAL GRS-C1', '265/65R17 ALL TERRAIN ALUMI (PU)', '265/60R18 ALUMI MLM'],
      ['FRONT WHEEL BRAKE', '16# DISC', '16# DISC', '17# DISC GR-S (COLOR)', '16# DISC', '16# DISC'],
      ['CRUISE CONTROL', 'CCS', 'CCS', 'CCS', 'CCS', 'CCS'],
      ['AUTO DISCONNECT DIFFERENTIAL', 'WITH', 'WITH', 'WITH', 'WITH', 'WITH'],
      ['DIFFERENTIAL LOCK', 'REAR DIFFERENTIAL LOCK', 'REAR DIFFERENTIAL LOCK', 'REAR DIFFERENTIAL LOCK', 'REAR DIFFERENTIAL LOCK', 'REAR DIFFERENTIAL LOCK'],
      ['VEHICLE STABILITY CONTROL', 'WITH+HAC+TSC', 'WITH+HAC+TSC', 'WITH+HAC+TSC', 'WITH+HAC+TSC', 'WITH+HAC+TSC'],
      ['THIRD SEAT', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT'],
      ['ROOF RAIL', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT'],
      ['REAR WINDOW DEFOGGER', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT'],
      ['AUTO AND EASY CLOSER DOOR', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT'],
      ['FRONT PERSONAL LAMP', 'WITH OVERHEAD CONSOLE', 'WITH OVERHEAD CONSOLE', 'WITH OVERHEAD CONSOLE', 'WITH OVERHEAD CONSOLE', 'WITH OVERHEAD CONSOLE'],
      ['REAR DOOR OUTSIDE HANDLE', 'WITH MLM GARNISH', 'CHROME FOR TAIL GATE', 'MATERIAL FOR TAIL GATE', 'CHROME FOR TAIL GATE', 'WITH MLM GARNISH'],
      ['SPEAKER', '6SPEAKERS (DOOR+TWEETER)', '6SPEAKERS (DOOR+TWEETER)', '6SPEAKERS (DOOR+TWEETER)', '6SPEAKERS (DOOR+TWEETER)', '6SPEAKERS (DOOR+TWEETER)'],
      ['HEADLAMP', 'MLM LED(PU)', 'LED', 'MLM LED(PU)', 'LED', 'MLM LED(PU)'],
      ['OUTSIDE REAR VIEW MIRROR', 'MLM BLK(ELECTRIC+RETRACTABLE+SIDE', 'CHROME ELECTRIC + RETRACTABLE + SIDE', 'MLM BLK(ELECTRIC+RETRACTABLE+SIDE', 'CHROME ELECTRIC + RETRACTABLE + SIDE', 'MLM BLK(ELECTRIC+RETRACTABLE+SIDE'],
      ['SIDE TURN SIGNAL LAMP', 'WITH SET ON OUTER MIRROR', 'WITH SET ON OUTER MIRROR', 'WITH SET ON OUTER MIRROR', 'WITH SET ON OUTER MIRROR', 'WITH SET ON OUTER MIRROR'],
      ['WIRELESS/SMART DOOR LOCK', 'WITH SMART+ID+ANSWER BACK', 'WITH SMART+ID+ANSWER BACK', 'WITH SMART+ID+ANSWER BACK', 'WITH SMART+ID+ANSWER BACK', 'WITH SMART+ID+ANSWER BACK'],
      ['STARTER HOLDING CONTROL', 'WITH', 'WITH', 'WITH', 'WITH', 'WITH'],
      ['STARTING SYSTEM', 'PUSH', 'PUSH', 'PUSH', 'PUSH', 'PUSH'],
      ['LOW FUEL CONSUMPTION ITEM', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT'],
      ['BATTERY', 'EN LN3(80D)', 'EN LN3(80D)', 'EN LN3(80D)', 'EN LN3(80D)', 'EN LN3(80D)'],
      ['ALTERNATOR', '100A', '100A', '100A', '100A', '100A'],
      ['STARTER MOTOR', 'RA1.4 1.4KW', 'RA1.4 1.4KW', 'RA1.4 1.4KW', 'RA1.4 1.4KW', 'RA1.4 1.4KW'],
      ['STEERING COLUMN', 'TILT&TELESCO WITHOUT LOCK', 'TILT&TELESCO WITHOUT LOCK', 'TILT&TELESCO WITHOUT LOCK', 'TILT&TELESCO WITHOUT LOCK', 'TILT&TELESCO WITHOUT LOCK'],
      ['MODEL YEAR', '26 MODEL', '26 MODEL', '26 MODEL', '26 MODEL', '26 MODEL'],
      ['OWNERS MANUAL', 'ARABIC+ENGLISH(SEPARATE)', 'ARABIC+ENGLISH(SEPARATE)', 'ARABIC+ENGLISH(SEPARATE)', 'ARABIC+ENGLISH(SEPARATE)', 'ARABIC+ENGLISH(SEPARATE)'],
      ['ROAD SIGN ASSIST', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT'],
      ['SPECIAL NOISE INSULATOR', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT', 'WITHOUT'],
      ['CHIPPING PROTECTOR (PAINTED)', 'ROCKER+DECK', 'ROCKER+DECK', 'ROCKER+DECK', 'ROCKER+DECK', 'ROCKER+DECK'],
      ['ECO DRIVE MODE', 'WITH(ECO+PWR S/W)', 'WITH(ECO+PWR S/W)', 'WITH(ECO+PWR S/W)', 'WITH(ECO+PWR S/W)', 'WITH(ECO+PWR S/W)'],
    ];

    const wsMatrix = XLSX.utils.aoa_to_sheet(matrixData);
    XLSX.utils.book_append_sheet(wb, wsMatrix, 'IMV3');

    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }
}
