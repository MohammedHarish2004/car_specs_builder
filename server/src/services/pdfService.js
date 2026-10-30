import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';
import { getDatabase } from '../db/database.js';
import { config } from '../config.js';

/**
 * Convert local image file to base64 Data URL for zero-latency, 100% reliable Puppeteer rendering
 */
function fileToBase64DataUrl(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const ext = path.extname(filePath).toLowerCase().replace('.', '');
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/png';
    const buffer = fs.readFileSync(filePath);
    return `data:${mime};base64,${buffer.toString('base64')}`;
  } catch (err) {
    console.error('Failed to encode image to base64:', filePath, err);
    return null;
  }
}

/**
 * Locate company logo
 */
function getCompanyLogoBase64() {
  const possiblePaths = [
    path.join(config.ROOT_DIR, 'client', 'src', 'assets', 'arabia_logo.png'),
    path.join(config.ROOT_DIR, 'server', 'src', 'assets', 'arabia_logo.png'),
    path.join(config.UPLOADS_DIR, 'arabia_logo.png'),
    path.join(config.ROOT_DIR, 'client', 'public', 'assets', 'arabia_logo.png'),
  ];

  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      const encoded = fileToBase64DataUrl(p);
      if (encoded) return encoded;
    }
  }
  return null;
}

/**
 * Generate PDF Spec Sheet matching the customer's design
 */
export async function generateVehicleSpecPdf({
  vehicleId,
  carName,
  carDescription,
  includeImages = true,
  includeLogo = true,
  imagesPerRow = 3,
  selectedColorId = null,
  selectedColorIds = [],
}) {
  const db = getDatabase();

  // 1. Fetch Vehicle Details
  const vehicle = db.prepare(`
    SELECT * FROM vehicle_models WHERE id = ?
  `).get(vehicleId);

  if (!vehicle) {
    throw new Error(`Vehicle model ID ${vehicleId} not found`);
  }

  // Update vehicle marketing name/description if provided
  if (carName !== undefined || carDescription !== undefined) {
    const finalName = carName !== undefined ? carName : vehicle.car_name;
    const finalDesc = carDescription !== undefined ? carDescription : vehicle.car_description;
    db.prepare(`
      UPDATE vehicle_models 
      SET car_name = ?, car_description = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(finalName, finalDesc, vehicleId);
    vehicle.car_name = finalName;
    vehicle.car_description = finalDesc;
  }

  // 2. Fetch Specifications categorized (Exclude 'N/A' as requested)
  const rawSpecs = db.prepare(`
    SELECT * FROM model_specifications
    WHERE vehicle_model_id = ? AND option_type != 'N/A' AND option_type IS NOT NULL
    ORDER BY 
      CASE option_type
        WHEN 'Technical' THEN 1
        WHEN 'Exterior' THEN 2
        WHEN 'Interior' THEN 3
        WHEN 'Safety' THEN 4
        WHEN 'Audio' THEN 5
        ELSE 6
      END ASC,
      option_code ASC
  `).all(vehicleId);

  // Group specs by option_type - only official categories
  const categorizedSpecs = {};
  const categoryOrder = ['Technical', 'Exterior', 'Interior', 'Safety', 'Audio'];

  categoryOrder.forEach(cat => {
    categorizedSpecs[cat] = [];
  });

  rawSpecs.forEach(spec => {
    const type = spec.option_type;
    if (categorizedSpecs[type]) {
      categorizedSpecs[type].push(spec);
    }
  });

  // 3. Fetch Images if requested
  let imagesToInclude = [];

  if (includeImages) {
    // If specific single color ID is requested
    if (selectedColorId) {
      const color = db.prepare(`SELECT * FROM vehicle_colors WHERE id = ? AND vehicle_model_id = ?`).get(selectedColorId, vehicleId);
      if (color) {
        const colorImages = db.prepare(`
          SELECT img.*, ? as color_name FROM vehicle_color_images img
          WHERE img.vehicle_color_id = ?
          ORDER BY img.display_order ASC
        `).all(color.color_name, color.id);
        imagesToInclude = colorImages;
      }
    } else if (selectedColorIds && selectedColorIds.length > 0) {
      // Multiple colors selected
      const placeholders = selectedColorIds.map(() => '?').join(',');
      const colorImages = db.prepare(`
        SELECT img.*, c.color_name FROM vehicle_color_images img
        JOIN vehicle_colors c ON img.vehicle_color_id = c.id
        WHERE c.id IN (${placeholders}) AND c.vehicle_model_id = ?
        ORDER BY c.display_order ASC, img.display_order ASC
      `).all(...selectedColorIds, vehicleId);
      imagesToInclude = colorImages;
    } else if (Array.isArray(selectedColorIds)) {
      // Explicitly passed empty array: user disabled all images
      imagesToInclude = [];
    } else {
      // Default to first color that has images
      const firstColorWithImages = db.prepare(`
        SELECT c.* FROM vehicle_colors c
        JOIN vehicle_color_images img ON img.vehicle_color_id = c.id
        WHERE c.vehicle_model_id = ?
        GROUP BY c.id
        ORDER BY c.display_order ASC
        LIMIT 1
      `).get(vehicleId);

      if (firstColorWithImages) {
        imagesToInclude = db.prepare(`
          SELECT img.*, ? as color_name FROM vehicle_color_images img
          WHERE img.vehicle_color_id = ?
          ORDER BY img.display_order ASC
        `).all(firstColorWithImages.color_name, firstColorWithImages.id);
      }
    }
  }

  // Convert images to base64 data URLs
  const encodedImages = [];
  for (const img of imagesToInclude) {
    let cleanRelPath = (img.image_path || '').replace(/^[/\\]+/, '');
    let fullPath = path.join(config.ROOT_DIR, cleanRelPath);
    if (!fs.existsSync(fullPath) && img.file_name) {
      fullPath = path.join(config.COLOR_IMAGES_DIR, img.file_name);
    }
    const dataUrl = fileToBase64DataUrl(fullPath);
    if (dataUrl) {
      encodedImages.push({
        ...img,
        dataUrl,
      });
    }
  }

  // 4. Logo Base64 (Only if includeLogo is true)
  const logoDataUrl = includeLogo ? getCompanyLogoBase64() : null;

  // 5. Generate HTML
  const htmlContent = buildSpecSheetHtml({
    vehicle,
    categorizedSpecs,
    images: encodedImages,
    logoDataUrl,
    includeImages: includeImages && encodedImages.length > 0,
    includeLogo,
    imagesPerRow: Number(imagesPerRow) === 6 ? 6 : 3,
  });

  // 6. Launch Puppeteer & print to PDF
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(htmlContent, { waitUntil: ['domcontentloaded', 'load'], timeout: 15000 });

    // Ensure output directory exists
    if (!fs.existsSync(config.PDF_OUTPUT_DIR)) {
      fs.mkdirSync(config.PDF_OUTPUT_DIR, { recursive: true });
    }

    // Save PDF as "<Car Name> <Katashiki>.pdf" - no other names, prefixes or timestamps
    function sanitizeFilenamePart(str) {
      if (!str) return '';
      return String(str)
        .replace(/[/\\:*?"<>|\r\n\t]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    const cleanCarName = sanitizeFilenamePart(vehicle.car_name);
    const cleanKatashiki = sanitizeFilenamePart(vehicle.katashiki);

    let baseName = '';
    if (cleanCarName && cleanKatashiki) {
      if (cleanCarName.toUpperCase().includes(cleanKatashiki.toUpperCase())) {
        baseName = cleanCarName;
      } else {
        baseName = `${cleanCarName} ${cleanKatashiki}`;
      }
    } else if (cleanCarName) {
      baseName = cleanCarName;
    } else if (cleanKatashiki) {
      baseName = cleanKatashiki;
    } else {
      baseName = 'Vehicle Spec Sheet';
    }

    const filename = `${baseName}.pdf`;
    const outputPath = path.join(config.PDF_OUTPUT_DIR, filename);

    await page.pdf({
      path: outputPath,
      format: 'A4',
      printBackground: true,
      margin: {
        top: '12mm',
        right: '14mm',
        bottom: '14mm',
        left: '14mm',
      },
    });

    const fileStats = fs.statSync(outputPath);

    return {
      success: true,
      filename,
      filePath: outputPath,
      fileSize: fileStats.size,
      includedImages: encodedImages.length,
      downloadUrl: `/api/pdf/download/${encodeURIComponent(filename)}`,
      previewUrl: `/api/pdf/preview/${encodeURIComponent(filename)}`,
    };
  } finally {
    await browser.close();
  }
}

/**
 * Build the exact HTML layout matching the customer's olive-green branding and modern UI specifications
 */
function buildSpecSheetHtml({
  vehicle,
  categorizedSpecs,
  images,
  logoDataUrl,
  includeImages,
  includeLogo,
  imagesPerRow = 3,
}) {
  const finalImagesPerRow = Number(imagesPerRow) === 6 ? 6 : 3;
  const carName = vehicle.car_name || vehicle.katashiki || 'Vehicle Specification';
  const carDescription = vehicle.car_description || `Model Year ${vehicle.model_year}`;
  const carCode = vehicle.katashiki ? `Model: ${vehicle.katashiki}` : '';

  // Group images by color variant
  const colorGroups = [];
  if (includeImages && images && images.length > 0) {
    const map = new Map();
    images.forEach(img => {
      const cName = img.color_name || 'Vehicle Render';
      if (!map.has(cName)) {
        map.set(cName, []);
      }
      map.get(cName).push(img);
    });

    for (const [colorName, colorImgs] of map.entries()) {
      colorGroups.push({
        colorName,
        images: colorImgs,
      });
    }
  }

  // Helper to format table rows inside a seamlessly curved card
  const renderKeyValueTable = (title, specs) => {
    if (!specs || specs.length === 0) return '';
    return `
      <div class="spec-card">
        <div class="spec-card-header">${escapeHtml(title)}</div>
        <table class="spec-card-table">
          <tbody>
            ${specs.map((s, idx) => `
              <tr class="${idx % 2 === 1 ? 'alt-row' : ''} ${s.is_highlighted ? 'highlighted-spec-row' : ''}">
                <td class="spec-key ${s.is_highlighted ? 'highlighted-spec-key' : ''}">${escapeHtml(s.option_value || s.option_code)}</td>
                <td class="spec-val ${s.is_highlighted ? 'highlighted-spec-val' : ''}">
                  <span class="spec-val-text ${s.is_highlighted ? 'highlighted-text' : ''}">${escapeHtml(s.customer_description || `${s.option_code} - ${s.option_value}`)}</span>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  // Helper for 2-column feature grids inside a seamlessly curved card
  const renderFeaturesTwoCol = (title, specs) => {
    if (!specs || specs.length === 0) return '';
    
    // Pair up items into 2 columns
    const rows = [];
    for (let i = 0; i < specs.length; i += 2) {
      rows.push({
        left: specs[i],
        right: specs[i + 1] || null,
      });
    }

    return `
      <div class="spec-card">
        <div class="spec-card-header">${escapeHtml(title)}</div>
        <table class="spec-card-table features-table">
          <tbody>
            ${rows.map((row, idx) => `
              <tr class="${idx % 2 === 1 ? 'alt-row' : ''}">
                <td class="feature-col left-col ${row.left && Boolean(row.left.is_highlighted) ? 'highlighted-feature' : ''}">
                  <span class="feature-title ${row.left && Boolean(row.left.is_highlighted) ? 'highlighted-text' : ''}">${escapeHtml(row.left.customer_description || row.left.option_value || row.left.option_code)}</span>
                </td>
                <td class="feature-col right-col ${row.right && Boolean(row.right.is_highlighted) ? 'highlighted-feature' : ''}">
                  ${row.right ? `
                    <span class="feature-title ${Boolean(row.right.is_highlighted) ? 'highlighted-text' : ''}">${escapeHtml(row.right.customer_description || row.right.option_value || row.right.option_code)}</span>
                  ` : ''}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(carName)} - Spec Sheet</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 14mm 14mm 14mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #1e293b;
      background: #ffffff;
      line-height: 1.4;
      font-size: 12px;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .spec-sheet-container {
      width: 100%;
      max-width: 100%;
      margin: 0 auto;
      box-sizing: border-box;
    }

    /* Top Header Section */
    .header-banner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 12px;
      border-bottom: 2px solid #cbd5e1;
      margin-bottom: 14px;
    }
    .header-left {
      flex: 1;
      padding-right: 20px;
    }
    .car-title {
      font-size: 24px;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: -0.4px;
      margin-bottom: 4px;
      text-transform: capitalize;
    }
    .car-subtitle {
      font-size: 14px;
      font-weight: 700;
      color: #6c8524; /* Olive green matching Arabia One logo */
      margin-bottom: 4px;
    }
    .car-code {
      font-size: 11.5px;
      font-weight: 700;
      color: #64748b;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .header-right {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      justify-content: center;
      min-width: 150px;
    }
    .company-logo {
      max-height: 60px;
      max-width: 190px;
      object-fit: contain;
    }

    /* Vehicle Images Gallery (Clean, No Backgrounds/Borders) */
    .gallery-container {
      margin-bottom: 16px;
      page-break-inside: avoid;
    }
    .color-gallery-block {
      margin-bottom: 12px;
    }
    .color-gallery-title {
      font-size: 11.5px;
      font-weight: 700;
      color: #5c721e;
      letter-spacing: 0.3px;
      margin-bottom: 7px;
      display: flex;
      align-items: center;
      gap: 6px;
      text-transform: uppercase;
    }
    .color-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #718d26;
      display: inline-block;
    }
    .gallery-grid-3 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      background: none;
      border: none;
      padding: 0;
    }
    .gallery-grid-3 .gallery-img-box {
      height: 135px;
      background: none;
      border: none;
      border-radius: 8px;
      overflow: hidden;
    }
    .gallery-grid-6 {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 8px;
      background: none;
      border: none;
      padding: 0;
    }
    .gallery-grid-6 .gallery-img-box {
      height: 92px;
      background: none;
      border: none;
      border-radius: 8px;
      overflow: hidden;
    }
    .gallery-strip {
      display: flex;
      gap: 8px;
      justify-content: flex-start;
      background: none;
      border: none;
      padding: 0;
    }
    .gallery-img-box {
      flex: 1;
      height: 96px;
      background: none;
      border: none;
      border-radius: 8px;
      overflow: hidden;
    }
    .gallery-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 8px;
      display: block;
      border: none;
    }

    /* Seamless Spec Card with Pixel-Perfect Curved Corners & Crisp Full Borders */
    .spec-card {
      border: 1.5px solid #94a3b8;
      border-radius: 8px;
      overflow: hidden; /* Clips the olive heading perfectly into the curve */
      margin-bottom: 14px;
      background: #ffffff;
      page-break-inside: avoid;
      box-sizing: border-box;
      width: 100%;
    }
    .spec-card-header {
      background: linear-gradient(135deg, #749027 0%, #5d751e 100%);
      color: #ffffff;
      font-size: 13px;
      font-weight: 800;
      padding: 8.5px 14px;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      box-sizing: border-box;
      width: 100%;
      border-bottom: 1.5px solid #4d6218;
    }
    .spec-card-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: separate;
      border-spacing: 0;
      font-size: 12px;
      border: none;
      background: #ffffff;
      box-sizing: border-box;
    }
    .spec-card-table tr td {
      border-bottom: 1px solid #cbd5e1;
      box-sizing: border-box;
    }
    .spec-card-table tr:last-child td {
      border-bottom: none;
    }
    .alt-row {
      background: #fafcf7;
    }
    .spec-key {
      width: 38%;
      padding: 7.5px 14px;
      font-weight: 600;
      color: #0f172a;
      border-right: 1px solid #cbd5e1;
      vertical-align: middle;
      font-size: 12px;
      word-break: break-word;
    }
    .spec-val {
      width: 62%;
      padding: 7.5px 14px;
      font-weight: 500;
      color: #334155;
      vertical-align: middle;
      font-size: 12px;
      word-break: break-word;
    }

    /* Features Grid (2 Columns with Center Divider) */
    .features-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: separate;
      border-spacing: 0;
      box-sizing: border-box;
    }
    .features-table tr td {
      border-bottom: 1px solid #cbd5e1;
      box-sizing: border-box;
    }
    .features-table tr:last-child td {
      border-bottom: none;
    }
    .feature-col {
      width: 50%;
      padding: 7.5px 14px;
      vertical-align: middle;
      font-size: 11.5px;
      font-weight: 600;
      color: #1e293b;
      word-break: break-word;
    }
    .left-col {
      border-right: 1px solid #cbd5e1;
    }
    .feature-title {
      display: block;
      line-height: 1.35;
    }

    /* Highlighted Specifications (Custom Requested Highlight in PDF) */
    .highlighted-feature,
    .highlighted-spec-row {
      background: #f7f9f2 !important; /* Clean, subtle tint (replaces dark yellow) */
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .left-col.highlighted-feature,
    .right-col.highlighted-feature,
    .highlighted-spec-key {
      border-left: 4px solid #526e17 !important; /* Elegant Arabia One Olive accent border */
      padding-left: 12px !important;
    }
    .highlighted-text {
      font-weight: 800 !important;
      color: #223806 !important; /* Crisp, high-contrast bold text */
    }
    .feature-content-wrapper {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
   
  </style>
</head>
<body>
  <div class="spec-sheet-container">
    <!-- Header -->
    <header class="header-banner">
      <div class="header-left">
        <h1 class="car-title">${escapeHtml(carName)}</h1>
        <p class="car-subtitle">${escapeHtml(carDescription)}</p>
        <p class="car-code">${escapeHtml(carCode)}</p>
      </div>
      ${includeLogo && logoDataUrl ? `
        <div class="header-right">
          <img src="${logoDataUrl}" alt="Arabia One" class="company-logo" />
        </div>
      ` : ''}
    </header>

    <!-- Images Gallery Grouped by Color (if included) -->
    ${includeImages && colorGroups.length > 0 ? `
      <div class="gallery-container">
        ${colorGroups.map(group => `
          <div class="color-gallery-block">
            ${colorGroups.length > 1 ? `
              <div class="color-gallery-title">
                <span class="color-dot"></span>
                <span>${escapeHtml(group.colorName)}</span>
              </div>
            ` : ''}
            <div class="${finalImagesPerRow === 6 ? 'gallery-grid-6' : 'gallery-grid-3'}">
              ${group.images.slice(0, 6).map(img => `
                <div class="gallery-img-box">
                  <img src="${img.dataUrl}" alt="${escapeHtml(img.caption || 'Vehicle Render')}" class="gallery-img" />
                </div>
              `).join('')}
            </div>
          </div>
        `).join('')}
      </div>
    ` : ''}

    <!-- 1. Technical Specs Table -->
    ${categorizedSpecs['Technical'] && categorizedSpecs['Technical'].length > 0 ? renderFeaturesTwoCol('Technical Specifications', categorizedSpecs['Technical']) : ''}

    <!-- 2. Exterior Features Table -->
    ${categorizedSpecs['Exterior'] && categorizedSpecs['Exterior'].length > 0 ? renderFeaturesTwoCol('Exterior Features', categorizedSpecs['Exterior']) : ''}

    <!-- 3. Interior Features Table -->
    ${categorizedSpecs['Interior'] && categorizedSpecs['Interior'].length > 0 ? renderFeaturesTwoCol('Interior Features', categorizedSpecs['Interior']) : ''}

    <!-- 4. Safety Features Table -->
    ${categorizedSpecs['Safety'] && categorizedSpecs['Safety'].length > 0 ? renderFeaturesTwoCol('Safety & Security', categorizedSpecs['Safety']) : ''}

    <!-- 5. Audio & Infotainment Table -->
    ${categorizedSpecs['Audio'] && categorizedSpecs['Audio'].length > 0 ? renderFeaturesTwoCol('Audio & Multimedia', categorizedSpecs['Audio']) : ''}
  </div>
</body>
</html>`;
}

function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
