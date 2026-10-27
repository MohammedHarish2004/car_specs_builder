import { getDatabase } from './database.js';
import { config } from '../config.js';
import fs from 'fs';
import path from 'path';

export function seedDatabase() {
  const db = getDatabase();
  console.log('Seeding initial data for Arabia One Car Spec Builder...');

  const insertVehicle = db.prepare(`
    INSERT OR IGNORE INTO vehicle_models (material_code, model_code, model_year, katashiki, sfx_code)
    VALUES (?, ?, ?, ?, ?)
  `);

  const insertTechnicalData = db.prepare(`
    INSERT OR IGNORE INTO technical_data (vehicle_model_id, option_code, option_value, import_batch_id)
    VALUES (?, ?, ?, ?)
  `);

  const insertDictionary = db.prepare(`
    INSERT OR IGNORE INTO specification_dictionary 
    (model_code, model_year, option_code, option_value, customer_description, option_type)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertModelSpec = db.prepare(`
    INSERT OR IGNORE INTO model_specifications
    (vehicle_model_id, option_code, option_value, customer_description, option_type, source)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertColorVariant = db.prepare(`
    INSERT OR IGNORE INTO vehicle_color_variants
    (vehicle_model_id, color_name, image_path, file_name, file_size, mime_type, display_order)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    // 1. Vehicle Models
    const v1Result = insertVehicle.run('LC300-2027-GRS', 'FJA300', '2027', 'FJA300R-GNTVX', 'G1');
    const v2Result = insertVehicle.run('LC300-2027-VXR', 'FJA300', '2027', 'FJA300R-GNUVX', 'V2');
    const v3Result = insertVehicle.run('PRADO-2026-ADV', 'GDJ250', '2026', 'GDJ250R-GNTZX', 'A1');
    const v4Result = insertVehicle.run('HILUX-2026-SR5', 'GUN126', '2026', 'GUN126R-DNTHX', 'S5');

    const v1Id = v1Result.lastInsertRowid || 1;
    const v2Id = v2Result.lastInsertRowid || 2;

    // 2. Dictionary entries (CRITICAL REQUIREMENT: distinct EURO 3, EURO 4, EURO 5)
    const dictionaryEntries = [
      ['FJA300', '2027', 'HAVE EURO', 'EURO 3', 'HAVE EURO 3', 'N/A'],
      ['FJA300', '2027', 'HAVE EURO', 'EURO 4', 'HAVE EURO 4', 'N/A'],
      ['FJA300', '2027', 'HAVE EURO', 'EURO 5', 'HAVE EURO 5', 'N/A'],
      ['FJA300', '2027', 'ENG', 'F33A-FTV', '3.3L V6 Twin-Turbo Diesel (304 HP / 700 Nm)', 'Exterior'],
      ['FJA300', '2027', 'SUNROOF', 'PWR TILT/SLIDE', 'Power Tilt & Slide Glass Moonroof with Jam Protection', 'Exterior'],
      ['FJA300', '2027', 'WHEEL', '20 INCH ALLOY', '20-Inch Matte Black Multi-Spoke GR Sport Alloy Wheels', 'Exterior'],
      ['FJA300', '2027', 'HEADLAMP', 'LED MATRIX', 'Adaptive High-Beam Matrix LED Projector Headlamps', 'Exterior'],
      ['FJA300', '2027', 'SEAT MAT', 'LEATHER', 'Premium Semi-Aniline Perforated Leather with GR Embossed Logos', 'Interior'],
      ['FJA300', '2027', 'AUDIO', 'JBL 14-SPK', 'JBL 14-Speaker High-Resolution Surround Audio System', 'Interior'],
      ['FJA300', '2027', 'CLIMATE', '4-ZONE AUTO', 'Quad-Zone Independent Climate Control with Nanoe-X Air Purifier', 'Interior'],
      ['FJA300', '2027', 'SAFETY', 'TSS 3.0', 'Toyota Safety Sense 3.0 Dynamic Radar Cruise & Lane Tracing', 'Interior'],
      ['FJA300', '2027', 'COOL BOX', 'CONSOLE', 'Front Center Console Integrated Refrigerated Cool Box', 'Interior'],

      // GDJ250 dictionary
      ['GDJ250', '2026', 'ENG', '1GD-FTV', '2.8L Turbo Diesel 4-Cylinder Engine with 48V Hybrid Assist', 'Exterior'],
      ['GDJ250', '2026', 'HAVE EURO', 'EURO 4', 'HAVE EURO 4 Emission Standard Compliant', 'N/A'],
      ['GDJ250', '2026', 'WHEEL', '18 INCH ALLOY', '18-Inch Dark Grey Rugged Off-Road Alloy Wheels', 'Exterior'],
      ['GDJ250', '2026', 'SEAT MAT', 'SYNTHETIC', 'Water-Repellent SofTex Synthetic Leather Trim', 'Interior'],
    ];

    for (const entry of dictionaryEntries) {
      insertDictionary.run(...entry);
    }

    // 3. Technical Raw Options for LC300 GRS
    const rawSpecsV1 = [
      ['HAVE EURO', 'EURO 4'],
      ['ENG', 'F33A-FTV'],
      ['SUNROOF', 'PWR TILT/SLIDE'],
      ['WHEEL', '20 INCH ALLOY'],
      ['HEADLAMP', 'LED MATRIX'],
      ['SEAT MAT', 'LEATHER'],
      ['AUDIO', 'JBL 14-SPK'],
      ['CLIMATE', '4-ZONE AUTO'],
      ['SAFETY', 'TSS 3.0'],
      ['COOL BOX', 'CONSOLE'],
    ];

    for (const [code, val] of rawSpecsV1) {
      insertTechnicalData.run(v1Id, code, val, 'BATCH-INITIAL-001');

      // Also populate vehicle model_specifications using matching dictionary
      const dictRow = db.prepare(`
        SELECT customer_description, option_type 
        FROM specification_dictionary
        WHERE model_code = 'FJA300' AND model_year = '2027' AND option_code = ? AND option_value = ?
      `).get(code, val);

      if (dictRow) {
        insertModelSpec.run(v1Id, code, val, dictRow.customer_description, dictRow.option_type, 'dictionary');
      }
    }

    // 4. Sample Colour Variant Images
    // Generate clean SVG-based demo images in the uploads directory
    const colors = [
      { name: 'Pearl White Metallic', hex: '#F3F4F6', border: '#D1D5DB', text: '#111827', order: 1, file: 'fja300_white.svg' },
      { name: 'Attitude Black Mica', hex: '#111827', border: '#374151', text: '#F9FAFB', order: 2, file: 'fja300_black.svg' },
      { name: 'Emotional Red II', hex: '#DC2626', border: '#991B1B', text: '#FFFFFF', order: 3, file: 'fja300_red.svg' },
      { name: 'Precious Silver Metallic', hex: '#9CA3AF', border: '#4B5563', text: '#111827', order: 4, file: 'fja300_silver.svg' },
    ];

    for (const c of colors) {
      const filePath = path.join(config.COLOR_IMAGES_DIR, c.file);
      const relativePath = path.posix.join('uploads', 'colors', c.file);

      // Create an automotive silhouette SVG representation
      const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450">
  <defs>
    <linearGradient id="grad_${c.order}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c.hex}" stop-opacity="0.95" />
      <stop offset="100%" stop-color="${c.border}" stop-opacity="1.0" />
    </linearGradient>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="15" stdDeviation="15" flood-opacity="0.3"/>
    </filter>
  </defs>
  <rect width="100%" height="100%" fill="#f8fafc"/>
  <g filter="url(#shadow)">
    <!-- Car body silhouette -->
    <path d="M 120 280 L 160 210 L 250 170 L 530 170 L 630 210 L 690 240 L 710 280 L 680 295 L 630 295 C 630 260 570 260 570 295 L 290 295 C 290 260 230 260 230 295 L 140 295 Z" 
          fill="url(#grad_${c.order})" stroke="${c.border}" stroke-width="4"/>
    <!-- Windows -->
    <path d="M 260 185 L 380 185 L 380 220 L 195 220 Z" fill="#1e293b" opacity="0.85"/>
    <path d="M 400 185 L 515 185 L 590 220 L 400 220 Z" fill="#1e293b" opacity="0.85"/>
    <!-- Wheels -->
    <circle cx="260" cy="295" r="42" fill="#0f172a" stroke="#64748b" stroke-width="6"/>
    <circle cx="260" cy="295" r="22" fill="#94a3b8"/>
    <circle cx="600" cy="295" r="42" fill="#0f172a" stroke="#64748b" stroke-width="6"/>
    <circle cx="600" cy="295" r="22" fill="#94a3b8"/>
  </g>
  <!-- Vehicle details badge -->
  <rect x="40" y="380" width="720" height="45" rx="8" fill="#0f172a" opacity="0.95"/>
  <text x="60" y="408" font-family="system-ui, sans-serif" font-size="16" font-weight="bold" fill="#ffffff">
    LAND CRUISER 300 (2027) — ${c.name.toUpperCase()}
  </text>
  <text x="730" y="408" text-anchor="end" font-family="system-ui, sans-serif" font-size="14" fill="#94a3b8">
    Display Order: #${c.order}
  </text>
</svg>
      `.trim();

      fs.writeFileSync(filePath, svg);
      insertColorVariant.run(
        v1Id,
        c.name,
        relativePath,
        c.file,
        Buffer.byteLength(svg),
        'image/svg+xml',
        c.order
      );
    }

    // 5. Sample Import History
    db.prepare(`
      INSERT OR IGNORE INTO import_history (filename, file_size, status, total_rows, imported_records, error_count, worksheet_name)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('Toyota_Specs_Master_2027_v1.xlsx', 1048576, 'SUCCESS', 12, 12, 0, 'Technical_Specs');
  });

  tx();
  console.log('Seeding completed successfully!');
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  seedDatabase();
}
