import { app, BrowserWindow, ipcMain, Menu, shell, dialog, nativeImage, Tray } from 'electron';
import fs from 'fs';
import path from 'path';
import http from 'http';
import https from 'https';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

process.on('uncaughtException', (error) => {
  console.error('UNCAUGHT EXCEPTION:', error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('UNHANDLED REJECTION:', reason);
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

let mainWindow = null;
let tray = null;
let isQuitting = false;

// Resolve app icon (works in both dev and packaged production)
function resolveAppIcon() {
  const possibleIconPaths = [
    path.join(__dirname, 'build', 'moto_spec.ico'),
    path.join(__dirname, 'build', 'moto_spec.png'),
    path.join(process.resourcesPath || '', 'build', 'moto_spec.ico'),
    path.join(process.resourcesPath || '', 'build', 'moto_spec.png'),
    path.join(__dirname, 'client', 'build', 'moto_spec.ico'),
    path.join(__dirname, 'client', 'src', 'assets', 'moto_spec.png'),
  ];
  for (const p of possibleIconPaths) {
    if (fs.existsSync(p)) {
      try {
        const img = nativeImage.createFromPath(p);
        if (img && !img.isEmpty()) {
          return img;
        }
      } catch (e) {
        console.error('Error creating image from path:', p, e);
      }
    }
  }
  return null;
}

let appIcon = resolveAppIcon();

const menuTemplate = [
  {
    label: 'File',
    submenu: [
      { role: 'quit', label: 'Quit Moto Spec' }
    ]
  },
  {
    label: 'Edit',
    submenu: [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'selectAll' }
    ]
  },
  {
    label: 'View',
    submenu: [
      { role: 'reload', label: 'Refresh', accelerator: 'F5' },
      { role: 'forceReload', label: 'Force Refresh', accelerator: 'CmdOrCtrl+Shift+R' },
      { role: 'toggleDevTools', label: 'Toggle Developer Tools', accelerator: 'F12' },
      { type: 'separator' },
      { role: 'resetZoom' },
      { role: 'zoomIn' },
      { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' }
    ]
  },
  {
    label: 'Window',
    submenu: [
      { role: 'minimize' },
      { role: 'close' }
    ]
  },
  {
    label: 'Help',
    submenu: [
      {
        label: 'Visit bright-uae.com',
        click: () => {
          shell.openExternal('https://bright-uae.com');
        }
      },
      { type: 'separator' },
      {
        label: 'About Moto Spec',
        click: () => {
          dialog.showMessageBox({
            type: 'info',
            title: 'About Moto Spec',
            message: 'Moto Spec — Car Specification Management System',
            detail: 'Enterprise Automotive Specification & Role System\nDeveloped by Bright Solution\nhttps://bright-uae.com'
          });
        }
      }
    ]
  }
];

const menu = Menu.buildFromTemplate(menuTemplate);
Menu.setApplicationMenu(menu);

app.setAppUserModelId("com.motospec.uae");

function createWindow() {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return;
  }

  const preloadPath = path.join(__dirname, 'preload.cjs');

  mainWindow = new BrowserWindow({
    width: 1300,
    height: 850,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: '#020617',
    icon: appIcon,
    title: 'Moto Spec - Car Specification Builder',
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Automatically retry loading if connection is temporarily refused during server startup
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    console.warn(`[Electron] Failed to load ${validatedURL}: ${errorDescription} (${errorCode})`);
    if (errorCode === -3) return; // ERR_ABORTED
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        console.log(`[Electron] Retrying load URL: ${validatedURL}`);
        mainWindow.loadURL(validatedURL);
      }
    }, 1200);
  });

  const loadTargetUrl = () => {
    if (isDev) {
      // In dev, probe Vite dev server on 3000
      const testReq = http.get('http://127.0.0.1:3000', (res) => {
        mainWindow.loadURL('http://127.0.0.1:3000');
      });
      testReq.on('error', () => {
        mainWindow.loadURL('http://127.0.0.1:4000');
      });
    } else {
      mainWindow.loadURL('http://127.0.0.1:4000');
    }
  };

  loadTargetUrl();

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const currentUrl = mainWindow.webContents.getURL();
    if (url !== currentUrl && !url.startsWith('http://localhost:')) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // Ensure downloads don't save with ugly UUID filenames if triggered via browser links
  mainWindow.webContents.session.on('will-download', (event, item) => {
    const rawFilename = item.getFilename();
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/i;
    if (uuidRegex.test(rawFilename) || rawFilename.startsWith('blob:')) {
      item.setSaveDialogOptions({
        defaultPath: 'Moto_Spec_Specification_Sheet.pdf',
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
      });
    }
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function waitForServer(callback, maxAttempts = 60) {
  let attempts = 0;
  const poll = () => {
    attempts++;
    const req = http.get('http://127.0.0.1:4000/api/health', (res) => {
      if (res.statusCode === 200) {
        callback();
      } else if (attempts < maxAttempts) {
        setTimeout(poll, 200);
      } else {
        console.warn('[Electron] Server wait reached timeout, continuing window launch...');
        callback();
      }
    });
    req.on('error', () => {
      if (attempts < maxAttempts) {
        setTimeout(poll, 200);
      } else {
        console.warn('[Electron] Server wait reached timeout, continuing window launch...');
        callback();
      }
    });
  };
  poll();
}

let serverProcess = null;

function getNodePath() {
  const packagedNode = path.join(process.resourcesPath || '', 'bin', 'node.exe');
  if (fs.existsSync(packagedNode)) {
    return packagedNode;
  }
  const localBin = path.join(__dirname, 'bin', 'node.exe');
  if (fs.existsSync(localBin)) {
    return localBin;
  }
  return 'node';
}

function isServerRunning(port = 4000) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(800, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function startServer() {
  const storagePath = process.env.BASE_STORAGE_PATH;
  console.log('Starting internal server with storage path:', storagePath);

  // 1. If server is already running on port 4000, reuse it
  const alreadyUp = await isServerRunning(4000);
  if (alreadyUp) {
    console.log('Internal server is already running on http://127.0.0.1:4000. Reusing active instance.');
    return;
  }

  // 2. Otherwise, spawn server using native Node.js runtime to guarantee 100% native module compatibility
  const nodeExe = getNodePath();
  const serverScript = path.join(__dirname, 'server', 'src', 'index.js');
  const serverDir = path.join(__dirname, 'server');
  const uploadsDir = path.join(storagePath, 'uploads');
  const configPath = path.join(app.getPath('userData'), 'storage-config.json');

  console.log(`Spawning server process: ${nodeExe} "${serverScript}"`);

  const possibleBrowserCandidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_BIN,
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['LOCALAPPDATA'] || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['LOCALAPPDATA'] || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ];
  let detectedBrowser = null;
  for (const b of possibleBrowserCandidates) {
    if (b && fs.existsSync(b)) {
      detectedBrowser = b;
      break;
    }
  }

  const serverEnv = {
    ...process.env,
    BASE_STORAGE_PATH: storagePath,
    APP_DATA_DIR: storagePath,
    APP_UPLOADS_DIR: uploadsDir,
    STORAGE_CONFIG_PATH: configPath,
    PORT: '4000',
    ELECTRON_APP: '1',
    ...(detectedBrowser ? { PUPPETEER_EXECUTABLE_PATH: detectedBrowser } : {}),
  };

  try {
    serverProcess = spawn(nodeExe, [serverScript], {
      cwd: serverDir,
      env: serverEnv,
      stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
      windowsHide: true,
    });

    const logFilePath = path.join(app.getPath('userData'), 'server.log');
    let logStream = null;
    try {
      logStream = fs.createWriteStream(logFilePath, { flags: 'a' });
    } catch (e) {}

    serverProcess.stdout.on('data', (d) => {
      const msg = d.toString();
      console.log(`[Server] ${msg.trim()}`);
      if (logStream) logStream.write(`[STDOUT ${new Date().toISOString()}] ${msg}`);
    });

    serverProcess.stderr.on('data', (d) => {
      const msg = d.toString();
      console.error(`[Server Error] ${msg.trim()}`);
      if (logStream) logStream.write(`[STDERR ${new Date().toISOString()}] ${msg}`);
    });

    serverProcess.on('exit', (code, sig) => {
      console.log(`Server process exited (code: ${code}, signal: ${sig})`);
      serverProcess = null;
    });
  } catch (err) {
    console.error('Failed to spawn server process:', err);
  }
}

app.on('ready', async () => {
  const configPath = path.join(app.getPath('userData'), 'storage-config.json');
  const rootConfigPath = path.join(__dirname, 'storage-config.json');
  let chosenStoragePath = null;

  // 1. Check if user already picked a path before
  if (fs.existsSync(configPath)) {
    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const existing = config.storagePath || config.dataDir || config.baseDir;
      if (existing && fs.existsSync(existing)) {
        chosenStoragePath = existing;
      }
    } catch (err) {
      console.error('Failed to read config from userData:', err);
    }
  }

  if (!chosenStoragePath && fs.existsSync(rootConfigPath)) {
    try {
      const config = JSON.parse(fs.readFileSync(rootConfigPath, 'utf8'));
      const existing = config.storagePath || config.dataDir || config.baseDir;
      if (existing && fs.existsSync(existing)) {
        chosenStoragePath = existing;
      }
    } catch (err) {
      console.error('Failed to read config from root:', err);
    }
  }

  // 2. If not, prompt the user to select one manually (Shown ONCE on installation)
  if (!chosenStoragePath) {
    const result = dialog.showOpenDialogSync({
      title: 'Select Storage Location for Moto Spec',
      properties: ['openDirectory', 'createDirectory'],
      message: 'Please select a folder where all data and the Database should be saved.'
    });

    if (result && result.length > 0) {
      chosenStoragePath = result[0];
    } else {
      dialog.showMessageBoxSync({
        type: 'warning',
        title: 'Storage Required',
        message: 'A storage location is required to run Moto Spec. The application will now close.'
      });
      app.quit();
      return;
    }
  }

  // Ensure target storage and uploads directory exist
  if (!fs.existsSync(chosenStoragePath)) {
    fs.mkdirSync(chosenStoragePath, { recursive: true });
  }
  const uploadsDir = path.join(chosenStoragePath, 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  // Copy initial seed database if not already present
  const targetDb = path.join(chosenStoragePath, 'car_spec.sqlite');
  if (!fs.existsSync(targetDb)) {
    const seedCandidates = [
      path.join(__dirname, 'data', 'car_spec.sqlite'),
      path.join(process.resourcesPath || '', 'data', 'car_spec.sqlite'),
      path.join(app.getAppPath(), 'data', 'car_spec.sqlite'),
    ];
    for (const seedDb of seedCandidates) {
      if (fs.existsSync(seedDb)) {
        try {
          fs.copyFileSync(seedDb, targetDb);
          if (fs.existsSync(`${seedDb}-wal`)) try { fs.copyFileSync(`${seedDb}-wal`, `${targetDb}-wal`); } catch (e) { }
          if (fs.existsSync(`${seedDb}-shm`)) try { fs.copyFileSync(`${seedDb}-shm`, `${targetDb}-shm`); } catch (e) { }
          console.log(`Initialized database from ${seedDb} to ${targetDb}`);
          break;
        } catch (e) {
          console.error('Failed copying seed database:', e);
        }
      }
    }
  }

  // Copy initial seed uploads if not already present
  const seedUploadsCandidates = [
    path.join(__dirname, 'uploads'),
    path.join(process.resourcesPath || '', 'uploads'),
    path.join(app.getAppPath(), 'uploads'),
  ];
  for (const seedUploads of seedUploadsCandidates) {
    if (fs.existsSync(seedUploads)) {
      try {
        const files = fs.readdirSync(seedUploads);
        for (const file of files) {
          if (file.startsWith('.')) continue;
          const src = path.join(seedUploads, file);
          const dest = path.join(uploadsDir, file);
          if (fs.statSync(src).isFile() && !fs.existsSync(dest)) {
            fs.copyFileSync(src, dest);
          }
        }
        break;
      } catch (e) {
        console.error('Failed copying seed uploads:', e);
      }
    }
  }

  // Save choice permanently: locked with NO access to change in the future
  const configPayload = {
    configured: true,
    configuredAt: new Date().toISOString(),
    storagePath: chosenStoragePath,
    baseDir: chosenStoragePath,
    dataDir: chosenStoragePath,
    dbPath: targetDb,
    uploadsDir: uploadsDir,
    locked: true
  };

  try {
    fs.writeFileSync(configPath, JSON.stringify(configPayload, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to write userData config:', err);
  }

  try {
    fs.writeFileSync(rootConfigPath, JSON.stringify(configPayload, null, 2), 'utf8');
  } catch (err) {
    // May be read-only inside Program Files
  }

  // Set environment variables for the backend
  process.env.BASE_STORAGE_PATH = chosenStoragePath;
  process.env.APP_DATA_DIR = chosenStoragePath;
  process.env.APP_UPLOADS_DIR = uploadsDir;
  process.env.STORAGE_CONFIG_PATH = configPath;
  process.env.PORT = '4000';

  await startServer();

  // Wait for server ready before creating window
  waitForServer(() => {
    createWindow();

    // System Tray Setup
    try {
      const iconToUse = resolveAppIcon() || appIcon;
      if (iconToUse && !iconToUse.isEmpty()) {
        tray = new Tray(iconToUse);
      } else {
        console.warn('[Electron] No valid appIcon found for system tray');
      }
    } catch (e) {
      console.error('[Electron] System tray setup error:', e);
    }

    if (tray) {
      const contextMenu = Menu.buildFromTemplate([
        {
          label: 'Open Moto Spec',
          click: () => {
            if (mainWindow) {
              mainWindow.show();
              mainWindow.focus();
            } else {
              createWindow();
            }
          }
        },
        { type: 'separator' },
        {
          label: 'Quit Moto Spec',
          click: () => {
            isQuitting = true;
            app.quit();
          }
        }
      ]);

      tray.setToolTip('Moto Spec Server (Running on LAN)');
      tray.setContextMenu(contextMenu);

      tray.on('double-click', () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        } else {
          createWindow();
        }
      });
    }
  });
});

const resolveLocalPdfPath = (url) => {
  if (!url) return null;

  let normalized = url.trim();

  if (normalized.startsWith('file://')) {
    try {
      return fileURLToPath(normalized);
    } catch (err) {
      return null;
    }
  }

  if (normalized.startsWith('http://') || normalized.startsWith('https://')) {
    try {
      const parsed = new URL(normalized);
      normalized = parsed.pathname;
    } catch (err) {
      return null;
    }
  }

  const filename = path.basename(normalized);

  const candidates = [
    path.join(process.env.BASE_STORAGE_PATH || app.getPath('userData'), 'uploads', filename),
    path.join(__dirname, 'uploads', filename),
    path.join(process.cwd(), 'uploads', filename),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[0];
};

const copyLocalFile = async (sourcePath, destPath) => {
  await fs.promises.copyFile(sourcePath, destPath);
};

const downloadRemoteFile = async (url, destPath) => {
  return new Promise((resolve, reject) => {
    if (!url || typeof url !== 'string' || !url.startsWith('http')) {
      return reject(new Error(`Invalid remote URL: ${url}`));
    }

    const client = url.startsWith('https://') ? https : http;
    const request = client.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return resolve(downloadRemoteFile(res.headers.location, destPath));
      }
      if (res.statusCode !== 200) {
        return reject(new Error(`Failed to download ${url}. Status: ${res.statusCode}`));
      }
      const fileStream = fs.createWriteStream(destPath);
      res.pipe(fileStream);
      fileStream.on('finish', () => fileStream.close(resolve));
      fileStream.on('error', reject);
    });

    request.on('error', reject);
  });
};

ipcMain.handle('save-pdf', async (event, { url, filename, base64Data }) => {
  if (!mainWindow) throw new Error('Main window is not available');
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: filename || 'Specification_Sheet.pdf',
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (canceled || !filePath) {
    return { canceled: true };
  }

  // If base64 data was supplied directly from the generator, write directly
  if (base64Data) {
    try {
      const buffer = Buffer.from(base64Data, 'base64');
      await fs.promises.writeFile(filePath, buffer);
      return { canceled: false, filePath };
    } catch (writeErr) {
      console.error('Failed writing base64 PDF:', writeErr);
    }
  }

  const localPath = resolveLocalPdfPath(url);
  if (localPath && fs.existsSync(localPath)) {
    await copyLocalFile(localPath, filePath);
    return { canceled: false, filePath };
  }

  return await downloadRemoteFile(url, filePath)
    .then(() => ({ canceled: false, filePath }))
    .catch((error) => {
      console.error('Download failed in main process:', error);
      throw error;
    });
});

ipcMain.handle('open-pdf', async (event, { url }) => {
  if (!url) throw new Error('PDF URL is required');
  const localPath = resolveLocalPdfPath(url);

  if (url.includes('localhost') || url.includes('127.0.0.1')) {
    if (localPath && fs.existsSync(localPath)) {
      await shell.openPath(localPath);
      return true;
    } else {
      throw new Error(`File deleted or not found: ${url}`);
    }
  }

  if (url.startsWith('http://') || url.startsWith('https://')) {
    await shell.openExternal(url);
    return true;
  }

  throw new Error(`Unable to open PDF: invalid URL or local path not found (${url})`);
});

ipcMain.handle('backup-pdfs', async (event, { documents = [] }) => {
  try {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory']
    });

    if (result.canceled || !result.filePaths.length) {
      return { canceled: true };
    }

    const backupFolder = result.filePaths[0];
    let backed = 0;
    let skipped = 0;

    const uploadsDir = path.join(process.env.BASE_STORAGE_PATH || process.cwd(), 'uploads');

    for (const doc of documents) {
      try {
        const publicId = doc.publicId || '';
        const sourceFilename = publicId.toLowerCase().endsWith('.pdf') ? publicId : `${publicId}.pdf`;
        const sourcePath = path.join(uploadsDir, sourceFilename);

        const destFilename = doc.decNo ? `${doc.decNo}.pdf` : sourceFilename;
        const destPath = path.join(backupFolder, destFilename);

        if (fs.existsSync(destPath)) {
          skipped++;
          continue;
        }

        if (fs.existsSync(sourcePath)) {
          fs.copyFileSync(sourcePath, destPath);
          backed++;
        }
      } catch (err) {
        console.error(err);
      }
    }

    // Backup uploads directory files
    try {
      if (fs.existsSync(uploadsDir)) {
        const filesInUploads = fs.readdirSync(uploadsDir);
        for (const file of filesInUploads) {
          const destPath = path.join(backupFolder, file);
          if (!fs.existsSync(destPath)) {
            const srcPath = path.join(uploadsDir, file);
            if (fs.statSync(srcPath).isFile()) {
              fs.copyFileSync(srcPath, destPath);
              backed++;
            }
          }
        }
      }
    } catch (err) {
      console.error('Failed to copy uploads directory files:', err);
    }

    // Backup Database file
    try {
      const storageDir = process.env.BASE_STORAGE_PATH || process.cwd();
      const dbFile = fs.existsSync(path.join(storageDir, 'car_spec.sqlite'))
        ? 'car_spec.sqlite'
        : 'moto_spec.sqlite';
      const dbSourcePath = path.join(storageDir, dbFile);
      const dbDestPath = path.join(backupFolder, dbFile);
      if (fs.existsSync(dbSourcePath)) {
        fs.copyFileSync(dbSourcePath, dbDestPath);
      }
    } catch (dbErr) {
      console.error('Failed to backup DB:', dbErr);
    }

    return { backed, skipped };
  } catch (err) {
    console.error(err);
    return { error: err.message };
  }
});

ipcMain.handle('select-auto-backup-folder', async (event) => {
  try {
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Select Backup Storage Folder for Moto Spec',
      properties: ['openDirectory', 'createDirectory', 'promptToCreate'],
      buttonLabel: 'Select Folder',
    });

    if (result.canceled || !result.filePaths.length) {
      return { canceled: true };
    }

    return { path: result.filePaths[0] };
  } catch (err) {
    console.error('Error selecting auto backup folder:', err);
    return { error: err.message };
  }
});

let isShuttingDown = false;

async function stopServer() {
  console.log('[Electron] Requesting graceful server shutdown...');

  // 1. Send shutdown request to local server endpoint
  try {
    await new Promise((resolve) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: 4000,
          path: '/api/internal/shutdown',
          method: 'POST',
          timeout: 2500,
        },
        (res) => {
          res.resume();
          res.on('end', resolve);
        }
      );
      req.on('error', () => resolve());
      req.on('timeout', () => {
        req.destroy();
        resolve();
      });
      req.end();
    });
  } catch (e) {
    // Ignore network errors
  }

  // 2. Also send IPC message and stdin shutdown if process handle exists
  if (serverProcess) {
    try {
      if (serverProcess.send) {
        serverProcess.send({ type: 'shutdown' });
      }
    } catch (e) { }

    try {
      if (serverProcess.stdin && !serverProcess.stdin.destroyed) {
        serverProcess.stdin.write('shutdown\n');
        serverProcess.stdin.end();
      }
    } catch (e) { }

    // Wait up to 2.5 seconds for the server process to exit cleanly
    const exited = await new Promise((resolve) => {
      if (!serverProcess || serverProcess.killed) return resolve(true);
      const timer = setTimeout(() => resolve(false), 2500);
      serverProcess.once('exit', () => {
        clearTimeout(timer);
        resolve(true);
      });
    });

    if (!exited && serverProcess) {
      console.warn('[Electron] Server did not exit in time, forcing termination...');
      try {
        serverProcess.kill();
      } catch (e) { }
    }
    serverProcess = null;
  }
}

app.on('before-quit', async (event) => {
  if (isShuttingDown) {
    return;
  }
  isQuitting = true;
  isShuttingDown = true;
  event.preventDefault();

  if (tray) {
    try {
      tray.destroy();
      tray = null;
    } catch (e) { }
  }

  try {
    await stopServer();
  } catch (err) {
    console.error('[Electron] Error stopping server on quit:', err);
  }

  app.exit(0);
});

app.on('will-quit', () => {
  if (serverProcess) {
    try {
      serverProcess.kill();
    } catch (e) { }
    serverProcess = null;
  }
});

app.on('window-all-closed', () => {
  if (isQuitting && process.platform !== 'darwin') {
    app.quit();
  }
});
