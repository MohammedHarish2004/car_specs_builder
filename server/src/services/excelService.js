import * as XLSX from 'xlsx';
import { getDatabase } from '../db/database.js';
import { syncDictionaryAndSpecifications, ensureVehicleSpecsPopulated } from './dictionarySyncService.js';

// Common synonyms for auto-detecting column headers in tabular mode
const COLUMN_SYNONYMS = {
  model_year: ['model year', 'modelyear', 'model_year', 'my', 'year'],
  katashiki: ['katashiki', 'katashiki code', 'model', 'model no', 'model_code', 'modelcode', 'frame', 'chassis'],
  sfx: ['sfx', 'sfx no', 'sfx no.', 'sfx code', 'sfx_code', 'sfx #', 'sfx_number', 'order'],
  option_code: ['option code', 'option_code', 'opt code', 'feature code', 'code'],
  option_value: ['option value', 'option_value', 'opt value', 'value', 'description value', 'spec value', 'option value 1'],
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

      // Scan Column A across all rows for key metadata rows (Katashiki, SFX, Model Name, Model Year)
      let katashikiRowIdx = -1;
      let legacyModelRowIdx = -1;
      let yearRowIdx = -1;
      let sfxRowIdx = -1;
      let sfxNameRowIdx = -1;
      let modelRowIdx = -1;
      let materialRowIdx = -1;

      for (let r = 0; r < rawAoA.length; r++) {
        const cell0 = String(rawAoA[r]?.[0] || '').trim().toLowerCase();
        if (cell0 === 'katashiki' || cell0 === 'katashiki code') {
          if (katashikiRowIdx === -1) katashikiRowIdx = r;
        } else if (
          cell0 === 'sfx' ||
          cell0 === 'sfx no' ||
          cell0 === 'sfx no.' ||
          cell0 === 'sfx code' ||
          cell0 === 'sfx_code' ||
          cell0.startsWith('sfx no') ||
          cell0.startsWith('sfx code')
        ) {
          if (sfxRowIdx === -1) sfxRowIdx = r;
        }else if (cell0 === 'model' || cell0 === 'model name' || cell0 === 'car name') {
          if (modelRowIdx === -1) modelRowIdx = r;
        } else if (cell0 === 'model code' || cell0 === 'model no') {
          if (legacyModelRowIdx === -1) legacyModelRowIdx = r;
        } else if (cell0 === 'model year' || cell0 === 'my' || cell0 === 'year') {
          if (yearRowIdx === -1) yearRowIdx = r;
        } else if (
          cell0 === 'material no' ||
          cell0 === 'material no.' ||
          cell0 === 'material code' ||
          cell0 === 'material_no' ||
          cell0 === 'material'
        ) {
          if (materialRowIdx === -1) materialRowIdx = r;
        }
      }

      // If no explicit katashiki row found, fallback to legacy model row
      if (katashikiRowIdx === -1 && legacyModelRowIdx >= 0) {
        katashikiRowIdx = legacyModelRowIdx;
      }

      // If Katashiki, Model, SFX or Year are found in Column A, it's a Matrix sheet!
      const metaCount = [katashikiRowIdx, legacyModelRowIdx, yearRowIdx, sfxRowIdx, modelRowIdx, materialRowIdx].filter(idx => idx >= 0).length;
      const firstRowCol0 = String(rawAoA[0]?.[0] || '').trim().toLowerCase();
      const firstRowCol1 = String(rawAoA[0]?.[1] || '').trim().toLowerCase();

      const isMatrix = metaCount >= 1 || (firstRowCol0.includes('option code') && firstRowCol1.includes('option value'));

      if (isMatrix) {
        const totalCols = (rawAoA[0] || []).length;
        const variantColumns = [];

        const metadataRowIndices = new Set(
          [katashikiRowIdx, legacyModelRowIdx, yearRowIdx, sfxRowIdx, sfxNameRowIdx, modelRowIdx, materialRowIdx].filter(idx => idx >= 0)
        );

        for (let c = 1; c < totalCols; c++) {
          const colHeader = String(rawAoA[0]?.[c] || '').trim();
          const kataVal = katashikiRowIdx >= 0 ? String(rawAoA[katashikiRowIdx]?.[c] || '').trim() : '';
          const sfxVal = sfxRowIdx >= 0 ? String(rawAoA[sfxRowIdx]?.[c] || '').trim() : '';
          const sfxNameVal = sfxNameRowIdx >= 0 ? String(rawAoA[sfxNameRowIdx]?.[c] || '').trim() : '';
          const modelVal = modelRowIdx >= 0 ? String(rawAoA[modelRowIdx]?.[c] || '').trim() : '';
          const rawYear = yearRowIdx >= 0 ? String(rawAoA[yearRowIdx]?.[c] || '').trim() : '';
          const yearVal = normalizeModelYear(rawYear, '2026');

          const carName = [modelVal, sfxNameVal].filter(Boolean).join(' ').trim();

          // Check if this column has ANY non-empty cell in the options rows
          let hasOptionData = false;
          for (let r = 1; r < rawAoA.length; r++) {
            if (metadataRowIndices.has(r)) continue;
            if (String(rawAoA[r]?.[c] || '').trim() !== '') {
              hasOptionData = true;
              break;
            }
          }

          // STRICT CHECK: Column must have Katashiki AND actual option data
          if (kataVal && hasOptionData) {
            variantColumns.push({
              colIndex: c,
              colHeader: colHeader || (kataVal ? `${kataVal}${sfxVal ? ` (${sfxVal})` : ''}` : `Option Value ${variantColumns.length + 1}`),
              katashiki: kataVal,
              sfx: sfxVal,
              sfxName: sfxNameVal,
              carName,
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
            katashikiRow: katashikiRowIdx >= 0 ? katashikiRowIdx + 1 : 2,
            sfxRow: sfxRowIdx >= 0 ? sfxRowIdx + 1 : null,
            yearRow: yearRowIdx >= 0 ? yearRowIdx + 1 : null,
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
    let katashikiRowIdx = -1;
    let legacyModelRowIdx = -1;
    let yearRowIdx = -1;
    let sfxRowIdx = -1;
    let sfxNameRowIdx = -1;
    let modelRowIdx = -1;
    let materialRowIdx = -1;

    // Scan Column A across all rows for key metadata rows
    for (let r = 0; r < rawAoA.length; r++) {
      const cell0 = String(rawAoA[r]?.[0] || '').trim().toLowerCase();
      if (cell0 === 'katashiki' || cell0 === 'katashiki code') {
        if (katashikiRowIdx === -1) katashikiRowIdx = r;
      } else if (
        cell0 === 'sfx' ||
        cell0 === 'sfx no' ||
        cell0 === 'sfx no.' ||
        cell0 === 'sfx code' ||
        cell0 === 'sfx_code' ||
        cell0.startsWith('sfx no') ||
        cell0.startsWith('sfx code')
      ) {
        if (sfxRowIdx === -1) sfxRowIdx = r;
      } else if (cell0 === 'model' || cell0 === 'model name' || cell0 === 'car name') {
        if (modelRowIdx === -1) modelRowIdx = r;
      } else if (cell0 === 'model code' || cell0 === 'model no') {
        if (legacyModelRowIdx === -1) legacyModelRowIdx = r;
      } else if (cell0 === 'model year' || cell0 === 'my' || cell0 === 'year') {
        if (yearRowIdx === -1) yearRowIdx = r;
      } else if (
        cell0 === 'material no' ||
        cell0 === 'material no.' ||
        cell0 === 'material code' ||
        cell0 === 'material_no' ||
        cell0 === 'material'
      ) {
        if (materialRowIdx === -1) materialRowIdx = r;
      }
    }

    if (matrixConfig.katashikiRow) katashikiRowIdx = matrixConfig.katashikiRow - 1;
    if (matrixConfig.sfxRow) sfxRowIdx = matrixConfig.sfxRow - 1;
    if (matrixConfig.yearRow) yearRowIdx = matrixConfig.yearRow - 1;

    if (katashikiRowIdx === -1 && legacyModelRowIdx >= 0) {
      katashikiRowIdx = legacyModelRowIdx;
    }

    const metadataRowIndices = new Set(
      [katashikiRowIdx, legacyModelRowIdx, yearRowIdx, sfxRowIdx, sfxNameRowIdx, modelRowIdx, materialRowIdx].filter(i => i >= 0)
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
      const katashiki = katashikiRowIdx >= 0 ? String(rawAoA[katashikiRowIdx]?.[c] || '').trim() : '';
      const sfx = sfxRowIdx >= 0 ? String(rawAoA[sfxRowIdx]?.[c] || '').trim() : '';
      const sfxName = sfxNameRowIdx >= 0 ? String(rawAoA[sfxNameRowIdx]?.[c] || '').trim() : '';
      const modelName = modelRowIdx >= 0 ? String(rawAoA[modelRowIdx]?.[c] || '').trim() : '';
      const rawYear = yearRowIdx >= 0 ? String(rawAoA[yearRowIdx]?.[c] || '').trim() : '';
      const materialNo = materialRowIdx >= 0 ? String(rawAoA[materialRowIdx]?.[c] || '').trim() : '';
      const modelYear = normalizeModelYear(rawYear, fallbackYear);

      const carName = [modelName, sfxName].filter(Boolean).join(' ').trim();

      // Check if this column has ANY non-empty cell in the options rows
      let hasOptionData = false;
      for (let r = 1; r < rawAoA.length; r++) {
        if (metadataRowIndices.has(r)) continue;
        if (String(rawAoA[r]?.[c] || '').trim() !== '') {
          hasOptionData = true;
          break;
        }
      }

      // Strictly require Katashiki (Model) AND actual option data
      if (!katashiki || !hasOptionData) {
        continue;
      }

      variants.push({
        colIndex: c,
        colHeader: colHeader || (katashiki ? `${katashiki}${sfx ? ` (${sfx})` : ''}` : `Option Value ${variants.length + 1}`),
        modelYear,
        katashiki,
        sfx,
        sfxName,
        carName,
        materialNo,
        optionsCount: 0,
      });
    }

    // Check if Option Type and/or Customer Details columns are present in row 0
    let optionTypeColIdx = -1;
    let fallbackCustomerDetailsColIdx = -1;

    for (let c = 1; c < totalCols; c++) {
      if (variants.some(v => v.colIndex === c)) continue;
      const h = String(rawAoA[0]?.[c] || '').trim().toLowerCase();
      if (h.includes('type') || h.includes('category')) {
        optionTypeColIdx = c;
      } else if (h.includes('customer') || h.includes('detail') || h.includes('desc')) {
        if (fallbackCustomerDetailsColIdx === -1) {
          fallbackCustomerDetailsColIdx = c;
        }
      }
    }

    // Determine dedicated customer details column for each variant (e.g. interleaved Col c + 1 or indexed)
    variants.forEach((variant, vIdx) => {
      // 1. Check adjacent column c + 1
      const nextCol = variant.colIndex + 1;
      if (nextCol < totalCols && !variants.some(v => v.colIndex === nextCol)) {
        const nextHeader = String(rawAoA[0]?.[nextCol] || '').trim().toLowerCase();
        if (nextHeader.includes('customer') || nextHeader.includes('detail') || nextHeader.includes('desc')) {
          variant.customerDetailsCol = nextCol;
          return;
        }
      }

      // 2. Check by index match: e.g. "Customer Details 1", "Customer Details 2"
      for (let c = 1; c < totalCols; c++) {
        if (variants.some(v => v.colIndex === c)) continue;
        const h = String(rawAoA[0]?.[c] || '').trim().toLowerCase();
        if ((h.includes('customer') || h.includes('detail') || h.includes('desc')) && h.includes(String(vIdx + 1))) {
          variant.customerDetailsCol = c;
          return;
        }
      }

      // 3. Fallback to single/first customer details column if present
      variant.customerDetailsCol = fallbackCustomerDetailsColIdx;
    });

    // 2. Extract technical options (skipping metadata rows and empty rows)
    for (let r = 1; r < rawAoA.length; r++) {
      if (metadataRowIndices.has(r)) continue;

      const optionCode = String(rawAoA[r]?.[0] || '').trim();
      if (!optionCode) continue;

      // Ignore any SFX / MODEL / GRADE / MATERIAL rows if present in raw excel files
      const normCode = optionCode.toLowerCase().replace(/[\s_-]+/g, '');
      if (normCode.startsWith('sfx') ||  normCode === 'sfxcode' || normCode === 'sfxname') continue;
      if (normCode === 'model' || normCode === 'modelno' || normCode === 'modelcode' || normCode === 'grade') continue;
      if (normCode.startsWith('material') || normCode === 'materialno' || normCode === 'materialcode') continue;

      const rowOptionType = optionTypeColIdx >= 0 ? String(rawAoA[r]?.[optionTypeColIdx] || '').trim() : '';

      variants.forEach(variant => {
        const optionValue = String(rawAoA[r]?.[variant.colIndex] || '').trim();
        if (!optionValue) return;

        const custCol = variant.customerDetailsCol !== undefined ? variant.customerDetailsCol : fallbackCustomerDetailsColIdx;
        const rowCustomerDetails = custCol >= 0 ? String(rawAoA[r]?.[custCol] || '').trim() : '';

        const uniqueKey = `${variant.modelYear}__${variant.katashiki}__${variant.sfx || ''}__${optionCode}__${optionValue}`.toUpperCase();

        if (seenCombos.has(uniqueKey)) {
          duplicateCount++;
          return;
        }
        seenCombos.add(uniqueKey);
        variant.optionsCount++;

        allRecords.push({
          rowNum: r + 1,
          variantCol: variant.colHeader,
          modelYear: variant.modelYear,
          katashiki: variant.katashiki,
          sfx: variant.sfx || '',
          carName: variant.carName || '',
          materialNo: variant.materialNo || '',
          optionCode,
          optionValue,
          customerDescription: rowCustomerDetails || '',
          optionType: rowOptionType || 'N/A',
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
      const modelYear = String(row[mapping.model_year] || '').trim();
      const katashiki = String(row[mapping.katashiki] || row[mapping.model_code] || '').trim();
      const sfx = String(row[mapping.sfx] || row[mapping.sfx_code] || '').trim();
      const optionCode = String(row[mapping.option_code] || '').trim();
      const optionValue = String(row[mapping.option_value] || '').trim();

      const rowErrors = [];
      if (!katashiki) rowErrors.push('Missing Katashiki / Model');
      if (!modelYear) rowErrors.push('Missing Model Year');
      if (!optionCode) rowErrors.push('Missing Option Code');
      if (!optionValue) rowErrors.push('Missing Option Value');

      if (rowErrors.length > 0) {
        errors.push({
          row: rowNum,
          katashiki: katashiki || 'N/A',
          optionCode: optionCode || 'N/A',
          optionValue: optionValue || 'N/A',
          issues: rowErrors,
        });
        return;
      }

      const inMemoryKey = `${modelYear}__${katashiki}__${sfx}__${optionCode}__${optionValue}`.toUpperCase();
      if (seenCombos.has(inMemoryKey)) {
        duplicateCount++;
        return;
      }
      seenCombos.add(inMemoryKey);

      validRecords.push({
        rowNum,
        modelYear,
        katashiki,
        sfx,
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
      if (['model', 'katashiki', 'model year', 'sfx'].some(k => cellText.includes(k))) {
        foundMetadataRows++;
      }
    }
    const firstRowHeader = String(rawAoA[0]?.[0] || '').trim().toLowerCase();
    const secondColHeader = String(rawAoA[0]?.[1] || '').trim().toLowerCase();

    return (foundMetadataRows >= 1 || (firstRowHeader.includes('option code') && secondColHeader.includes('option value'))) ? 'matrix' : 'tabular';
  }

  /**
   * Execute verified import transactionally into SQLite database
   */
  static executeImport(buffer, sheetName, mappingOrConfig, filename, fileSize) {
    const db = getDatabase();
    const parsed = this.parseAndValidate(buffer, sheetName, mappingOrConfig);
    const { validCount, errors, allRecords, variants } = parsed;

    if (validCount === 0) {
      throw new Error('No valid records found in the selected sheet to import.');
    }

    const findVehicleStmt = db.prepare(`
      SELECT id, car_name, sfx, material_no FROM vehicle_models 
      WHERE model_year = ? 
        AND (katashiki = ? OR (katashiki IS NULL AND ? IS NULL))
        AND (sfx = ? OR (sfx IS NULL AND ? IS NULL) OR (sfx = '' AND ? = ''))
    `);

    const insertVehicleStmt = db.prepare(`
      INSERT INTO vehicle_models (model_year, katashiki, sfx, car_name, material_no)
      VALUES (?, ?, ?, ?, ?)
    `);

    const updateVehicleCarNameStmt = db.prepare(`
      UPDATE vehicle_models 
      SET car_name = ? 
      WHERE id = ? AND (car_name IS NULL OR car_name = '')
    `);

    const updateVehicleMaterialNoStmt = db.prepare(`
      UPDATE vehicle_models 
      SET material_no = ? 
      WHERE id = ? AND (material_no IS NULL OR material_no = '')
    `);

    const findDuplicateMaterialStmt = db.prepare(`
      SELECT id, model_year, katashiki, sfx, material_no
      FROM vehicle_models
      WHERE UPPER(TRIM(material_no)) = UPPER(?) AND id != ?
      LIMIT 1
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
        const { modelYear, katashiki, sfx, carName, materialNo, optionCode, optionValue } = record;

        const cleanSfx = (sfx || '').trim();
        const vKey = `${modelYear}__${katashiki || ''}__${cleanSfx}`;
        let vehicleId = vehicleCache.get(vKey);

        if (!vehicleId) {
          const existing = findVehicleStmt.get(
            modelYear,
            katashiki || null, katashiki || null,
            cleanSfx, cleanSfx, cleanSfx
          );

          if (existing) {
            vehicleId = existing.id;
            if (carName && (!existing.car_name || existing.car_name.trim() === '')) {
              updateVehicleCarNameStmt.run(carName, vehicleId);
            }
            const cleanMaterialNo = (materialNo || '').trim();
            if (cleanMaterialNo && (!existing.material_no || existing.material_no.trim() === '')) {
              const dupMat = findDuplicateMaterialStmt.get(cleanMaterialNo, vehicleId);
              if (dupMat) {
                throw new Error(
                  `Duplicate Material Code "${cleanMaterialNo}" in Excel import (already assigned to ${dupMat.katashiki || 'vehicle'}${dupMat.sfx ? ` [${dupMat.sfx}]` : ''}, Year ${dupMat.model_year}). Each vehicle must have a unique Material Code.`
                );
              }
              updateVehicleMaterialNoStmt.run(cleanMaterialNo, vehicleId);
            }
          } else {
            const cleanMaterialNo = (materialNo || '').trim();
            if (cleanMaterialNo) {
              const dupMat = findDuplicateMaterialStmt.get(cleanMaterialNo, -1);
              if (dupMat) {
                throw new Error(
                  `Duplicate Material Code "${cleanMaterialNo}" in Excel import (already assigned to ${dupMat.katashiki || 'vehicle'}${dupMat.sfx ? ` [${dupMat.sfx}]` : ''}, Year ${dupMat.model_year}). Each vehicle must have a unique Material Code.`
                );
              }
            }
            const insertResult = insertVehicleStmt.run(
              modelYear,
              katashiki || null,
              cleanSfx,
              carName || null,
              cleanMaterialNo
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

        // Auto-match Specification Dictionary or use Excel imported customer details & option type
        const dictMatch = findDictionaryStmt.get(optionCode, optionValue);
        let custDesc = '';
        let optType = 'N/A';
        let source = 'auto-generated';

        if (record.customerDescription && record.customerDescription.trim()) {
          custDesc = String(record.customerDescription).trim().toUpperCase();
          source = 'excel_matrix_import';
        } else if (dictMatch && dictMatch.customer_description) {
          custDesc = String(dictMatch.customer_description).trim().toUpperCase();
          optType = dictMatch.option_type || 'N/A';
          source = 'dictionary';
        } else {
          // Default concatenated customer description in uppercase
          custDesc = `${optionCode} - ${optionValue}`.toUpperCase();
        }

        if (record.optionType && record.optionType.trim() && record.optionType !== 'N/A') {
          optType = record.optionType.trim();
        } else if (optType === 'N/A' && dictMatch && dictMatch.option_type && dictMatch.option_type !== 'N/A') {
          optType = dictMatch.option_type.trim();
        }

        insertModelSpecStmt.run(vehicleId, optionCode, optionValue, custDesc, optType, source);
      });
    });

    transaction();

    // Automatically sync dictionary and newly imported specifications
    try {
      syncDictionaryAndSpecifications(db);
    } catch (syncErr) {
      console.warn('Post-import dictionary sync warning:', syncErr.message);
    }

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
      ['Katashiki', 'GGN125L-DTTHKV', 'GGN121L-DTTHKV', 'GUN126L-DTTHKV', 'TGN126L-DTTHKV', 'KUN125L-DTTHKV'],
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

  /**
   * Export multiple vehicles in Matrix layout (Option Code in Col A, Option Value 1..N in subsequent cols)
   * Infinite number of vehicles supported. Format matches matrix import format exactly.
   */
  static exportMatrixWorkbook(vehicleIds = []) {
    const db = getDatabase();
    if (!db) {
      throw new Error('Database is not initialized.');
    }

    const ids = [...new Set((Array.isArray(vehicleIds) ? vehicleIds : [vehicleIds])
      .map(id => parseInt(id, 10))
      .filter(id => !isNaN(id) && id > 0))];

    if (ids.length === 0) {
      throw new Error('At least one vehicle must be selected for Excel matrix export.');
    }

    const placeholders = ids.map(() => '?').join(',');
    const vehicles = db.prepare(`
      SELECT id, model_year, katashiki, sfx, material_no, car_name, car_description
      FROM vehicle_models
      WHERE id IN (${placeholders})
      ORDER BY katashiki ASC, sfx ASC, model_year DESC
    `).all(...ids);

    if (vehicles.length === 0) {
      throw new Error('No matching vehicle records found for the selected IDs.');
    }

    // Ensure specs are populated for all selected vehicles
    for (const v of vehicles) {
      ensureVehicleSpecsPopulated(db, v.id);
    }

    // Query specs from model_specifications
    const specs = db.prepare(`
      SELECT vehicle_model_id, option_code, option_value, customer_description, option_type
      FROM model_specifications
      WHERE vehicle_model_id IN (${placeholders})
      ORDER BY option_code ASC
    `).all(...vehicles.map(v => v.id));

    // Also fallback check technical_data for any options not in model_specifications
    const techData = db.prepare(`
      SELECT vehicle_model_id, option_code, option_value
      FROM technical_data
      WHERE vehicle_model_id IN (${placeholders})
      ORDER BY option_code ASC
    `).all(...vehicles.map(v => v.id));

    // Also query specification_dictionary for fallback customer descriptions and option categories
    const dictRows = db.prepare(`
      SELECT option_code, option_value, customer_description, option_type
      FROM specification_dictionary
    `).all();

    const dictDescMap = new Map();
    const dictTypeMap = new Map();
    for (const d of dictRows) {
      const code = String(d.option_code || '').trim().toUpperCase();
      const val = String(d.option_value || '').trim();
      if (code && val && d.customer_description) {
        dictDescMap.set(`${code}__${val}`, String(d.customer_description).trim());
      }
      if (code && d.option_type && d.option_type !== 'N/A' && !dictTypeMap.has(code)) {
        dictTypeMap.set(code, String(d.option_type).trim());
      }
    }

    // Map of vehicleId -> Map<optionCode, string (option_value)>
    // Map of vehicleId -> Map<optionCode, string (customer_description)>
    const vehicleOptionsMap = new Map();
    const vehicleCustomerMap = new Map();
    for (const v of vehicles) {
      vehicleOptionsMap.set(v.id, new Map());
      vehicleCustomerMap.set(v.id, new Map());
    }

    // 1. First fill from technical_data
    for (const t of techData) {
      const code = String(t.option_code || '').trim();
      const val = String(t.option_value || '').trim();
      if (!code || !val) continue;
      const vMap = vehicleOptionsMap.get(t.vehicle_model_id);
      if (vMap && !vMap.has(code)) {
        vMap.set(code, val);
      }
      const cMap = vehicleCustomerMap.get(t.vehicle_model_id);
      if (cMap && !cMap.has(code)) {
        const fallbackDesc = dictDescMap.get(`${code.toUpperCase()}__${val}`);
        if (fallbackDesc) cMap.set(code, fallbackDesc);
      }
    }

    // 2. Then overwrite/supplement with model_specifications (user edits take priority)
    const codeTypeMap = new Map();
    for (const s of specs) {
      const code = String(s.option_code || '').trim();
      const val = String(s.option_value || '').trim();
      if (!code) continue;
      const vMap = vehicleOptionsMap.get(s.vehicle_model_id);
      if (vMap) {
        vMap.set(code, val);
      }
      const cMap = vehicleCustomerMap.get(s.vehicle_model_id);
      if (cMap) {
        const desc = s.customer_description ? String(s.customer_description).trim() : (dictDescMap.get(`${code.toUpperCase()}__${val}`) || '');
        if (desc) cMap.set(code, desc);
      }
      if (s.option_type && s.option_type !== 'N/A' && !codeTypeMap.has(code)) {
        codeTypeMap.set(code, String(s.option_type).trim());
      }
    }

    // Collect all distinct option codes across all vehicles
    const metadataCodes = new Set([
      'sfx', 'sfxcode', 'sfxname', 'model', 'modelno', 'modelcode', 'grade',
      'materialno', 'materialcode', 'katashiki', 'modelyear', 'year', 'my', 'material'
    ]);

    const allOptionCodes = new Set();
    for (const [_, vMap] of vehicleOptionsMap.entries()) {
      for (const code of vMap.keys()) {
        const norm = code.toLowerCase().replace(/[\s_-]+/g, '');
        if (!metadataCodes.has(norm)) {
          allOptionCodes.add(code);
        }
      }
    }

    const sortedOptionCodes = Array.from(allOptionCodes).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );

    // Build Sheet 1: Matrix Array-of-Arrays (AOA) with Option Code, Option Value 1, Customer Details 1, Option Value 2, Customer Details 2, ... Option Type
    const aoa1 = [];

    const isSingle = vehicles.length === 1;
    const singleV = vehicles[0];

    // Order: Option Code, Option Value 1, Customer Details 1, Option Value 2, Customer Details 2, ... Option Type
    const headerRow1 = ['Option Code'];
    vehicles.forEach((_, i) => {
      const num = i + 1;
      headerRow1.push(`Option Value ${num}`);
      headerRow1.push(`Customer Details ${num}`);
    });
    headerRow1.push('Option Type');
    aoa1.push(headerRow1);

    // Metadata Rows matching matrix template structure:
    // For each vehicle: 2 columns [value, '']
    // Final column: ''
    aoa1.push(['Model', ...vehicles.flatMap(v => [v.car_name || '', '']), '']);
    aoa1.push(['Katashiki', ...vehicles.flatMap(v => [v.katashiki || '', '']), '']);
    aoa1.push(['SFX No', ...vehicles.flatMap(v => [v.sfx || '', '']), '']);
    aoa1.push(['Model Year', ...vehicles.flatMap(v => [v.model_year ? String(v.model_year) : '', '']), '']);
    aoa1.push(['Material No', ...vehicles.flatMap(v => [v.material_no || '', '']), '']);

    // Specification Rows:
    // [code, val1, desc1, val2, desc2, ... valN, descN, optType]
    for (const code of sortedOptionCodes) {
      const optType = codeTypeMap.get(code) || dictTypeMap.get(code.toUpperCase()) || 'N/A';
      const row = [code];
      for (const v of vehicles) {
        const val = vehicleOptionsMap.get(v.id)?.get(code) || '';
        const desc = vehicleCustomerMap.get(v.id)?.get(code) || '';
        row.push(val);
        row.push(desc);
      }
      row.push(optType);
      aoa1.push(row);
    }

    // Build Sheet 2: Vehicle-by-Vehicle Customer Details Matrix
    const aoa2 = [];
    const headerRow2 = [
      'Option Code',
      ...vehicles.map((_, i) => `Customer Details ${i + 1}`),
      'Option Type',
    ];
    aoa2.push(headerRow2);

    aoa2.push(['Model', ...vehicles.map(v => v.car_name || ''), '']);
    aoa2.push(['Katashiki', ...vehicles.map(v => v.katashiki || ''), '']);
    aoa2.push(['SFX No', ...vehicles.map(v => v.sfx || ''), '']);
    aoa2.push(['Model Year', ...vehicles.map(v => v.model_year ? String(v.model_year) : ''), '']);
    aoa2.push(['Material No', ...vehicles.map(v => v.material_no || ''), '']);

    for (const code of sortedOptionCodes) {
      const optType = codeTypeMap.get(code) || dictTypeMap.get(code.toUpperCase()) || 'N/A';
      const row = [code];
      for (const v of vehicles) {
        const d = vehicleCustomerMap.get(v.id)?.get(code) || '';
        row.push(d);
      }
      row.push(optType);
      aoa2.push(row);
    }

    // Create Worksheets & Workbook
    const ws1 = XLSX.utils.aoa_to_sheet(aoa1);
    ws1['!cols'] = [
      { wch: 30 }, // Option Code
      ...vehicles.flatMap(() => [
        { wch: 36 }, // Option Value i
        { wch: 42 }, // Customer Details i
      ]),
      { wch: 16 }, // Option Type
    ];

    const ws2 = XLSX.utils.aoa_to_sheet(aoa2);
    ws2['!cols'] = [
      { wch: 30 }, // Option Code
      ...vehicles.map(() => ({ wch: 42 })), // Customer Details 1..N
      { wch: 16 }, // Option Type
    ];

    const wb = XLSX.utils.book_new();
    const firstKatashiki = vehicles[0]?.katashiki || 'Vehicles';
    const baseModelPrefix = firstKatashiki.includes('-')
      ? firstKatashiki.split('-')[0].trim()
      : firstKatashiki.trim();

    const cleanSheetName1 = isSingle
      ? `${(singleV.katashiki || 'Vehicle').substring(0, 18)}_Specs`.replace(/[*?:/\[\]\\]/g, '_')
      : `${baseModelPrefix.substring(0, 18)}_Matrix`.replace(/[*?:/\[\]\\]/g, '_');
    const cleanSheetName2 = isSingle
      ? `${(singleV.katashiki || 'Vehicle').substring(0, 15)}_Customer`.replace(/[*?:/\[\]\\]/g, '_')
      : `${baseModelPrefix.substring(0, 15)}_Customer_Specs`.replace(/[*?:/\[\]\\]/g, '_');

    XLSX.utils.book_append_sheet(wb, ws1, cleanSheetName1 || 'Specs_Export');
    XLSX.utils.book_append_sheet(wb, ws2, cleanSheetName2 || 'Customer_Specs');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const filename = isSingle
      ? `${singleV.katashiki || 'Vehicle'}${singleV.sfx ? `_${singleV.sfx}` : ''}_Specs_${Date.now()}.xlsx`
      : `${baseModelPrefix || 'Vehicles'}_Comparison_Matrix_${Date.now()}.xlsx`;

    return {
      buffer,
      filename,
      vehiclesCount: vehicles.length,
      optionsCount: sortedOptionCodes.length,
    };
  }
}
