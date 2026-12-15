import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execSync } from 'child_process';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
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
 * Fast header parser to extract image pixel dimensions without heavy native libraries
 */
function getImageDimensions(buffer) {
  if (!buffer || buffer.length < 24) return null;
  // PNG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) {
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }
  // JPEG
  if (buffer[0] === 0xFF && buffer[1] === 0xD8) {
    let offset = 2;
    while (offset < buffer.length - 8) {
      if (buffer[offset] !== 0xFF) break;
      const marker = buffer[offset + 1];
      if (marker === 0xD9 || marker === 0xDA) break; // EOI or SOS
      const len = buffer.readUInt16BE(offset + 2);
      if (
        (marker >= 0xC0 && marker <= 0xC3) ||
        (marker >= 0xC5 && marker <= 0xC7) ||
        (marker >= 0xC9 && marker <= 0xCB) ||
        (marker >= 0xCD && marker <= 0xCF)
      ) {
        return {
          height: buffer.readUInt16BE(offset + 5),
          width: buffer.readUInt16BE(offset + 7),
        };
      }
      offset += 2 + len;
    }
  }
  // WebP
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    const type = buffer.toString('ascii', 12, 16);
    if (type === 'VP8 ' && buffer.length >= 30) {
      return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
    }
    if (type === 'VP8L' && buffer.length >= 25) {
      const b0 = buffer[21], b1 = buffer[22], b2 = buffer[23], b3 = buffer[24];
      return { width: 1 + (((b1 & 0x3F) << 8) | b0), height: 1 + (((b3 & 0xF) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6)) };
    }
    if (type === 'VP8X' && buffer.length >= 30) {
      return { width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) };
    }
  }
  return null;
}

/**
 * Locate company logo
 */
function getCompanyLogoBase64() {
  const possiblePaths = [
    path.join(config.ROOT_DIR, 'client', 'src', 'assets', 'pdf_logo.png'),
    path.join(config.ROOT_DIR, 'server', 'src', 'assets', 'pdf_logo.png'),
    path.join(config.ROOT_DIR, 'client', 'public', 'assets', 'pdf_logo.png'),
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
 * Auto-detect Chromium or system-installed browser (Edge, Chrome, Brave)
 * Guarantees 100% reliable PDF generation on packaged client PCs without requiring npm install
 */
export function getBrowserExecutablePath() {
  // 1. Environment variable override
  if (process.env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) {
    return process.env.CHROME_BIN;
  }

  // 2. Default Puppeteer downloaded Chromium (available in dev environment)
  try {
    const pptrPath = puppeteer.executablePath();
    if (pptrPath && fs.existsSync(pptrPath)) {
      return pptrPath;
    }
  } catch (e) {
    // Puppeteer executablePath() throws if revision not in ~/.cache/puppeteer
  }

  // 3. Bundled resources in Electron app package
  const bundledCandidates = [
    path.join(process.resourcesPath || '', 'chrome-win', 'chrome.exe'),
    path.join(process.resourcesPath || '', 'bin', 'chrome.exe'),
    path.join(process.resourcesPath || '', 'chromium', 'chrome.exe'),
    path.join(config.ROOT_DIR, 'bin', 'chrome.exe'),
  ];
  for (const b of bundledCandidates) {
    if (b && fs.existsSync(b)) return b;
  }

  // 4. Windows Standard System Browsers (Edge & Chrome)
  if (process.platform === 'win32') {
    const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const programFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
    const localAppData = process.env['LOCALAPPDATA'] || '';
    const programData = process.env['ProgramData'] || 'C:\\ProgramData';
    const userProfile = process.env['USERPROFILE'] || '';
    const systemDrive = process.env['SystemDrive'] || 'C:';

    const winCandidates = [
      // Microsoft Edge (Standard Chromium browser pre-installed on 100% of Windows 10 & 11 PCs)
      path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(systemDrive, 'Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(systemDrive, 'Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(programData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(userProfile, 'AppData', 'Local', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),

      // Google Chrome
      path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(systemDrive, 'Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(systemDrive, 'Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(userProfile, 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),

      // Brave Browser
      path.join(programFiles, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(programFilesX86, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
    ];

    for (const p of winCandidates) {
      if (p && fs.existsSync(p)) return p;
    }

    // Windows PATH fallback via where.exe
    try {
      const whereEdge = execSync('where msedge', { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim().split(/\r?\n/)[0];
      if (whereEdge && fs.existsSync(whereEdge)) return whereEdge;
    } catch (e) {}

    // Windows Registry fallback
    try {
      const regOut = execSync('reg query "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe" /ve', { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] });
      const match = regOut.match(/REG_SZ\s+(.*)/i);
      if (match && match[1] && fs.existsSync(match[1].trim())) {
        return match[1].trim();
      }
    } catch (e) {}
  }

  // 5. Linux Standard Browsers
  if (process.platform === 'linux') {
    const linuxCandidates = [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium',
      '/usr/bin/microsoft-edge',
      '/snap/bin/chromium',
    ];
    for (const p of linuxCandidates) {
      if (p && fs.existsSync(p)) return p;
    }
  }

  // 6. macOS Standard Browsers
  if (process.platform === 'darwin') {
    const macCandidates = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ];
    for (const p of macCandidates) {
      if (p && fs.existsSync(p)) return p;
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
  includeSpecs = true,
  includeImages = true,
  includeLogo = true,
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
        WHEN 'Interior' THEN 2
        WHEN 'Exterior' THEN 3
        WHEN 'Safety' THEN 4
        WHEN 'Audio' THEN 5
        ELSE 6
      END ASC,
      option_code ASC
  `).all(vehicleId);

  // Group specs by option_type - only official categories
  const categorizedSpecs = {};
  const categoryOrder = ['Technical', 'Interior', 'Exterior', 'Safety', 'Audio'];

  categoryOrder.forEach(cat => {
    categorizedSpecs[cat] = [];
  });

  rawSpecs.forEach(spec => {
    const type = spec.option_type;
    if (categorizedSpecs[type]) {
      categorizedSpecs[type].push(spec);
    }
  });

  // Sort specifications alphabetically within each category box as requested
  categoryOrder.forEach(cat => {
    categorizedSpecs[cat].sort((a, b) => {
      const nameA = (a.customer_description || a.option_value || a.option_code || '').trim().toLowerCase();
      const nameB = (b.customer_description || b.option_value || b.option_code || '').trim().toLowerCase();
      return nameA.localeCompare(nameB, undefined, { numeric: true, sensitivity: 'base' });
    });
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

  // Convert images to base64 data URLs and extract image dimensions
  const encodedImages = [];
  for (const img of imagesToInclude) {
    let cleanRelPath = (img.image_path || '').replace(/^[/\\]+/, '');
    let fullPath = path.join(config.ROOT_DIR, cleanRelPath);
    if (!fs.existsSync(fullPath) && img.file_name) {
      fullPath = path.join(config.COLOR_IMAGES_DIR, img.file_name);
    }
    if (fs.existsSync(fullPath)) {
      try {
        const buffer = fs.readFileSync(fullPath);
        const dims = getImageDimensions(buffer);
        const ext = path.extname(fullPath).toLowerCase().replace('.', '');
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/png';
        const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`;

        const width = dims?.width || 1600;
        const height = dims?.height || 1000;
        // Calculate proportional height for 210mm width
        const heightMm = (210 * (height / width)).toFixed(2);

        encodedImages.push({
          ...img,
          dataUrl,
          width,
          height,
          heightMm,
        });
      } catch (err) {
        console.error('Failed to read image for PDF:', fullPath, err);
      }
    }
  }

  // 4. Logo Base64 (Only if includeLogo is true)
  const logoDataUrl = includeLogo ? getCompanyLogoBase64() : null;

  const hasImages = Boolean(includeImages && encodedImages.length > 0);
  if (!includeSpecs && !hasImages) {
    throw new Error('No specifications or images selected to generate PDF.');
  }

  // 5. Generate HTML
  const htmlContent = buildSpecSheetHtml({
    vehicle,
    categorizedSpecs,
    images: encodedImages,
    logoDataUrl,
    includeSpecs: Boolean(includeSpecs),
    includeImages: hasImages,
    includeLogo,
  });

  // 6. Launch Puppeteer & print to PDF
  const browserExecutable = getBrowserExecutablePath();
  const tempUserDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'motospec-pdf-'));

  const launchOptions = {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
      '--no-zygote',
      '--disable-extensions',
      `--user-data-dir=${tempUserDataDir}`,
    ],
  };

  if (browserExecutable) {
    launchOptions.executablePath = browserExecutable;
  }

  let browser;
  try {
    browser = await puppeteer.launch(launchOptions);
  } catch (launchErr) {
    console.warn('[PDF] Failed to launch with options:', launchOptions.executablePath, launchErr.message);
    if (launchOptions.executablePath) {
      delete launchOptions.executablePath;
      browser = await puppeteer.launch(launchOptions);
    } else {
      throw launchErr;
    }
  }

  try {
    const page = await browser.newPage();
    await page.setContent(htmlContent, { waitUntil: ['domcontentloaded', 'load'], timeout: 15000 });

    // Save PDF as "<Car Name> [<Material Code>] [<Color Name(s)>].pdf" (no model no. / katashiki)
    // Remove '/' completely (no hyphen or space replacement)
    function sanitizeFilenamePart(str) {
      if (!str) return '';
      return String(str)
        .replace(/\//g, '')
        .replace(/[\\:*?"<>|\r\n\t]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    const cleanCarName = sanitizeFilenamePart(vehicle.car_name);
    const cleanMaterialNo = sanitizeFilenamePart(vehicle.material_no);

    const nameParts = [];
    if (cleanCarName) {
      nameParts.push(cleanCarName);
    }

    // Include Material Code only if vehicle has one
    if (cleanMaterialNo && !cleanCarName.toUpperCase().includes(cleanMaterialNo.toUpperCase())) {
      nameParts.push(cleanMaterialNo);
    }

    // Include Color Name(s) only when PDF is generated with images
    if (includeImages && encodedImages.length > 0) {
      const uniqueColors = [...new Set(
        encodedImages
          .map(img => sanitizeFilenamePart(img.color_name))
          .filter(Boolean)
      )];
      if (uniqueColors.length > 0) {
        nameParts.push(uniqueColors.join(' '));
      }
    }

    const baseFilename = nameParts.length > 0 ? nameParts.join(' ') : 'Vehicle Spec Sheet';
    const filename = `${baseFilename}.pdf`;

    const pdfUint8Array = await page.pdf({
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: false,
      margin: includeSpecs
        ? {
            top: '12mm',
            right: '14mm',
            bottom: '15mm',
            left: '14mm',
          }
        : {
            top: '0mm',
            right: '0mm',
            bottom: '0mm',
            left: '0mm',
          },
    });

    let pdfBuffer = Buffer.from(pdfUint8Array);

    // Stamp page numbers cleanly via pdf-lib:
    // - Spec pages: clean bottom-right margin text
    // - Image pages: ONLY ONE small page-number badge with white background in the bottom-right corner
    try {
      const pdfDoc = await PDFDocument.load(pdfBuffer);
      const totalPages = pdfDoc.getPageCount();
      const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const specPageCount = Math.max(0, totalPages - encodedImages.length);

      for (let pageIndex = 0; pageIndex < totalPages; pageIndex++) {
        const pageNumber = pageIndex + 1;
        const pdfPage = pdfDoc.getPage(pageIndex);
        const { width } = pdfPage.getSize();
        const text = `Page ${pageNumber} of ${totalPages}`;

        if (pageIndex < specPageCount) {
          // Spec pages: bottom-right margin text (matches 14mm right / 15mm bottom margin)
          const textSize = 8;
          const textWidth = helvetica.widthOfTextAtSize(text, textSize);
          const textX = Math.max(10, width - 39.685 - textWidth);
          const textY = 18;

          pdfPage.drawText(text, {
            x: textX,
            y: textY,
            size: textSize,
            font: helvetica,
            color: rgb(0.392, 0.455, 0.545),
          });
        } else {
          // Image pages: ONLY ONE small badge with background in the bottom-right corner
          const textSize = 7;
          const textWidth = helveticaBold.widthOfTextAtSize(text, textSize);
          const textHeight = helveticaBold.heightAtSize(textSize);

          const paddingX = 5.5;
          const paddingY = 3;
          const boxWidth = textWidth + paddingX * 2;
          const boxHeight = textHeight + paddingY * 2;

          const boxX = Math.max(6, width - boxWidth - 8);
          const boxY = 8;

          pdfPage.drawRectangle({
            x: boxX,
            y: boxY,
            width: boxWidth,
            height: boxHeight,
            color: rgb(1, 1, 1),
            borderWidth: 0.5,
            borderColor: rgb(0.78, 0.78, 0.78),
          });

          pdfPage.drawText(text, {
            x: boxX + paddingX,
            y: boxY + paddingY + 0.8,
            size: textSize,
            font: helveticaBold,
            color: rgb(0, 0, 0),
          });
        }
      }

      const modifiedBytes = await pdfDoc.save();
      pdfBuffer = Buffer.from(modifiedBytes);
    } catch (stampErr) {
      console.error('[PDF] Failed to stamp page numbers:', stampErr);
    }

    // Save to disk if UPLOADS_DIR exists so download & preview URLs work reliably
    try {
      if (config.UPLOADS_DIR) {
        fs.writeFileSync(path.join(config.UPLOADS_DIR, filename), pdfBuffer);
      }
    } catch (saveErr) {
      console.warn('[PDF] Failed to save generated PDF to UPLOADS_DIR:', saveErr.message);
    }

    return {
      success: true,
      filename,
      fileSize: pdfBuffer.length,
      pdfBase64: pdfBuffer.toString('base64'),
      includedImages: encodedImages.length,
      downloadUrl: `/api/pdf/download/${encodeURIComponent(filename)}`,
      previewUrl: `/api/pdf/preview/${encodeURIComponent(filename)}`,
    };
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    try {
      fs.rmSync(tempUserDataDir, { recursive: true, force: true });
    } catch (e) {}
  }
}

/**
 * Build the exact HTML layout matching the customer's olive-green branding and modern UI specifications
 */
export function buildSpecSheetHtml({
  vehicle,
  categorizedSpecs,
  images,
  logoDataUrl,
  includeSpecs = true,
  includeImages,
  includeLogo,
}) {
  const rawCarName = (vehicle.car_name || vehicle.katashiki || 'Vehicle Specification').trim();
  const carName = rawCarName;
  const modelYear = vehicle.model_year ? String(vehicle.model_year).trim() : '';
  const carTitle = rawCarName; // Model year removed from title as requested
  const carDescription = (vehicle.car_description || '').trim();

  // Material Code (only if entered)
  const materialNo = (vehicle.material_no || '').trim();

  const rawKatashiki = (vehicle.katashiki || '').trim();
  const modelCode = rawKatashiki
    ? `${rawKatashiki}` : '';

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
        <table class="spec-card-table">
          <thead>
            <tr>
              <th colspan="2" class="spec-card-header">${escapeHtml(title)}</th>
            </tr>
          </thead>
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
        <table class="spec-card-table features-table">
          <thead>
            <tr>
              <th colspan="2" class="spec-card-header">${escapeHtml(title)}</th>
            </tr>
          </thead>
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
      size: ${includeSpecs ? 'A4 portrait' : `210mm ${images?.[0]?.heightMm || 140}mm`};
      margin: ${includeSpecs ? '12mm 14mm 15mm 14mm' : '0'};
    }
    @page specSheet {
      size: A4 portrait;
      margin: 12mm 14mm 15mm 14mm;
    }
    ${images && images.length > 0 ? images.map((img, idx) => `
      @page dedicatedImagePage_${idx} {
        size: 210mm ${img.heightMm || 140}mm;
        margin: 0;
      }
    `).join('\n') : ''}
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
      margin: 0;
      padding: 0;
    }
    .spec-sheet-container {
      page: specSheet;
      width: 100%;
      max-width: 100%;
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    table.spec-document-layout {
      width: 100%;
      border-collapse: collapse;
      border-spacing: 0;
      border: none;
      background: transparent;
    }
    table.spec-document-layout > thead {
      display: table-header-group;
    }
    table.spec-document-layout > tbody {
      display: table-row-group;
    }
    table.spec-document-layout > thead > tr > td,
    table.spec-document-layout > tbody > tr > td {
      border: none;
      padding: 0;
      margin: 0;
      background: transparent;
    }

    /* Top Header Section */
    .header-banner {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      padding-bottom: 12px;
      border-bottom: 2px solid #cbd5e1;
      margin-bottom: 14px;
    }
    .header-left {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      text-align: left;
      min-width: 0;
    }
    .company-logo {
      max-height: 52px;
      max-width: 165px;
      object-fit: contain;
      display: block;
    }
    .car-title {
      font-size: 19px;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: -0.3px;
      margin-bottom: 3px;
      text-transform: uppercase;
      line-height: 1.2;
    }
    .car-subtitle {
      font-size: 11px;
      font-weight: 600;
      color: #556b1f; /* Olive green matching Moto Spec logo */
      line-height: 1.35;
      margin-bottom: 4px;
      max-width: 95%;
    }
    .header-model-year-row {
      display: flex;
      align-items: center;
      gap: 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
      line-height: 1.4;
      margin-top: 4px;
      margin-bottom: 3px;
      white-space: nowrap;
    }
    .header-year-value {
      font-weight: 800;
      color: #556b1f;
      font-size: 11.5px;
    }
    .header-meta-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 16px;
      margin-top: 2px;
    }
    .header-meta-row {
      display: flex;
      align-items: baseline;
      gap: 5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 10.5px;
      line-height: 1.3;
    }
    .header-meta-label {
      font-weight: 800;
      color: #64748b;
      font-size: 9.5px;
      letter-spacing: 0.3px;
    }
    .header-meta-value {
      font-weight: 700;
      color: #0f172a;
    }
    .header-right {
      display: flex;
      align-items: flex-start;
      justify-content: flex-end;
      flex-shrink: 0;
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
    .gallery-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px;
      background: none;
      border: none;
      padding: 0;
    }
    .gallery-grid-2 .gallery-img-box {
      height: 195px;
      background: none;
      border: none;
      border-radius: 8px;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .gallery-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px;
      background: none;
      border: none;
      padding: 0;
    }
    .gallery-grid-2 .gallery-img-box {
      height: 180px;
      background: none;
      border: none;
      border-radius: 8px;
      overflow: hidden;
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
      height: 140px;
      background: none;
      border: none;
      border-radius: 8px;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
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
      display: flex;
      align-items: center;
      justify-content: center;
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
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .gallery-img {
      max-width: 100%;
      max-height: 100%;
      width: auto;
      height: auto;
      object-fit: contain;
      border-radius: 8px;
      display: block;
      border: none;
      margin: auto;
    }

    /* Seamless Spec Card allowing smooth continuation across page breaks (no empty page gaps) */
    .spec-card {
      border: 1.5px solid #94a3b8;
      border-radius: 8px;
      overflow: visible;
      margin-bottom: 14px;
      background: #ffffff;
      break-inside: auto;
      page-break-inside: auto;
      -webkit-box-decoration-break: clone;
      box-decoration-break: clone;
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
      text-align: left;
      box-sizing: border-box;
      width: 100%;
      border-bottom: 1.5px solid #4d6218;
      border-top-left-radius: 6px;
      border-top-right-radius: 6px;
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
    .spec-card-table thead {
      display: table-header-group;
    }
    .spec-card-table tbody tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .spec-card-table tbody tr td {
      border-bottom: 1px solid #cbd5e1;
      box-sizing: border-box;
    }
    .spec-card-table tbody tr:last-child td {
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
    .left-col.highlighted-feature,
    .right-col.highlighted-feature,
    .highlighted-spec-key {
      border-left: 4px solid #526e17 !important; /* Elegant Moto Spec Olive accent border */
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

    /* Dedicated Full-Page Image Showcase (ONLY IMAGE, NO TITLE, NO FOOTER, NO BACKGROUND) */
    ${images && images.length > 0 ? images.map((img, idx) => `
      .dedicated-image-page-${idx} {
        page: dedicatedImagePage_${idx};
        width: 210mm;
        height: ${img.heightMm || 140}mm;
      }
    `).join('\n') : ''}
    .dedicated-image-page {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      display: block;
      overflow: hidden;
      background: none;
    }
    .dedicated-image-page.with-page-break {
      page-break-before: always;
      break-before: page;
    }
    .standalone-vehicle-image {
      width: 100%;
      height: 100%;
      display: block;
      object-fit: cover;
      border: none;
      outline: none;
      box-shadow: none;
      background: none;
      margin: 0;
      padding: 0;
    }
   
  </style>
</head>
<body>
  ${includeSpecs ? `
  <div class="spec-sheet-container">
    <table class="spec-document-layout">
      <thead>
        <tr>
          <td>
            <!-- Header Banner: Repeats on all pages -->
            <header class="header-banner">
              <div class="header-left">
                <h1 class="car-title">${escapeHtml(carTitle)}</h1>
                <!-- Car Description (commented out as requested - uncomment in future if needed)
                ${carDescription ? `<p class="car-subtitle">${escapeHtml(carDescription.toUpperCase())}</p>` : ''}
                -->
                ${modelYear ? `
                  <div class="header-model-year-row">
                    <span class="header-meta-label">MODEL YEAR:</span>
                    <span class="header-meta-value header-year-value">${escapeHtml(modelYear)}</span>
                  </div>
                ` : ''}
                ${(modelCode || materialNo) ? `
                  <div class="header-meta-group">
                    ${modelCode ? `
                      <div class="header-meta-row">
                        <span class="header-meta-label">MODEL CODE:</span>
                        <span class="header-meta-value">${escapeHtml(modelCode)}</span>
                      </div>
                    ` : ''}
                    ${materialNo ? `
                      <div class="header-meta-row">
                        <span class="header-meta-label">MATERIAL CODE:</span>
                        <span class="header-meta-value">${escapeHtml(materialNo)}</span>
                      </div>
                    ` : ''}
                  </div>
                ` : ''}
              </div>

              <div class="header-right">
                ${includeLogo && logoDataUrl ? `
                  <img src="${logoDataUrl}" alt="Moto Spec" class="company-logo" />
                ` : ''}
              </div>
            </header>
          </td>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <!-- 1. Technical Specs Table -->
            ${categorizedSpecs['Technical'] && categorizedSpecs['Technical'].length > 0
              ? renderFeaturesTwoCol('Technical Specifications', categorizedSpecs['Technical'])
              : ''}

            <!-- 2. Interior Features Table -->
            ${categorizedSpecs['Interior'] && categorizedSpecs['Interior'].length > 0
              ? renderFeaturesTwoCol('Interior Features', categorizedSpecs['Interior'])
              : ''}

            <!-- 3. Exterior Features Table -->
            ${categorizedSpecs['Exterior'] && categorizedSpecs['Exterior'].length > 0
              ? renderFeaturesTwoCol('Exterior Features', categorizedSpecs['Exterior'])
              : ''}

            <!-- 4. Safety Features Table -->
            ${categorizedSpecs['Safety'] && categorizedSpecs['Safety'].length > 0
              ? renderFeaturesTwoCol('Safety & Security', categorizedSpecs['Safety'])
              : ''}

            <!-- 5. Audio & Infotainment Table -->
            ${categorizedSpecs['Audio'] && categorizedSpecs['Audio'].length > 0
              ? renderFeaturesTwoCol('Audio & Multimedia', categorizedSpecs['Audio'])
              : ''}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  ` : ''}

  <!-- Dedicated Standalone Full-Page Images: ONLY IMAGE, NO TITLE, NO FOOTER, NO BACKGROUND -->
  ${includeImages && images && images.length > 0 ? `
    ${images.map((img, idx) => `
      <div class="dedicated-image-page dedicated-image-page-${idx} ${(includeSpecs || idx > 0) ? 'with-page-break' : ''}">
        <img 
          src="${img.dataUrl}" 
          alt="${escapeHtml(img.caption || img.color_name || 'Vehicle Photo')}" 
          class="standalone-vehicle-image" 
        />
      </div>
    `).join('')}
  ` : ''}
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
