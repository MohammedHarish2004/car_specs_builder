import express from 'express';
import cors from 'cors';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { config } from './config.js';
import { getDatabase } from './db/database.js';
import { initSocketIO, emitEntityChange } from './socket.js';

// Import routers
import authRouter from './routes/auth.js';
import usersRouter from './routes/users.js';
import dashboardRouter from './routes/dashboard.js';
import vehiclesRouter from './routes/vehicles.js';
import excelRouter from './routes/excel.js';
import specificationsRouter from './routes/specifications.js';
import dictionaryRouter from './routes/dictionary.js';
import colorsRouter from './routes/colors.js';
import pdfRouter from './routes/pdf.js';
import backupRouter from './routes/backup.js';
import { startAutoBackupScheduler, pruneAutoBackupLogs } from './services/autoBackupService.js';

import setupRouter from './routes/setup.js';

const app = express();
const httpServer = http.createServer(app);
const io = initSocketIO(httpServer);
app.set('io', io);

// Middlewares
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Attach Socket.IO emitter to request object for use in all routes
app.use((req, res, next) => {
  req.io = io;
  req.emitChange = emitEntityChange;
  next();
});

// Static file serving for uploads (serves dynamically from configured directory)
app.use('/uploads', (req, res, next) => {
  if (!config.isConfigured || !config.UPLOADS_DIR) {
    return res.status(404).json({ error: 'Uploads directory not configured' });
  }
  express.static(config.UPLOADS_DIR)(req, res, next);
});
app.use('/uploads/colors', (req, res, next) => {
  if (!config.isConfigured || !config.UPLOADS_DIR) {
    return res.status(404).json({ error: 'Uploads directory not configured' });
  }
  express.static(config.UPLOADS_DIR)(req, res, next);
});

// Setup Router (Public: called before login on first installation)
app.use('/api/setup', setupRouter);

// Ensure database is initialized if already configured
if (config.isConfigured) {
  getDatabase();
}

// Guard all application routes if storage is not configured yet
app.use((req, res, next) => {
  if (req.path.startsWith('/api/setup') || req.path === '/api/health') {
    return next();
  }
  if (!config.isConfigured) {
    return res.status(503).json({
      success: false,
      needSetup: true,
      error: 'Storage locations have not been configured yet. Please complete initial setup.',
    });
  }
  next();
});

// API Routes
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    database: 'connected',
    uploadsDir: config.UPLOADS_DIR,
  });
});

app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/vehicles', vehiclesRouter);
app.use('/api/excel', excelRouter);
app.use('/api/specifications', specificationsRouter);
app.use('/api/dictionary', dictionaryRouter);
app.use('/api/colors', colorsRouter);
app.use('/api/pdf', pdfRouter);
app.use('/api/backup', backupRouter);

// Serve static frontend build (React SPA) in production
const clientDist = path.join(config.ROOT_DIR, 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Error handler
app.use((err, req, res, next) => {
  console.error('API Error:', err);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal Server Error',
  });
});

let serverInstance = null;

export function startBackend(storagePath, port = config.PORT) {
  if (serverInstance) {
    return Promise.resolve(serverInstance);
  }
  return new Promise((resolve) => {
    serverInstance = httpServer.listen(port, '0.0.0.0', () => {
      console.log(`Server running on LAN (0.0.0.0) at port ${port}`);
      console.log(`Database path: ${config.DB_PATH}`);
      console.log(`Uploads path: ${config.UPLOADS_DIR}`);
      pruneAutoBackupLogs();
      startAutoBackupScheduler();
      resolve(serverInstance);
    });
  });
}

// Auto-start if executed directly or when not controlled by Electron
const isDirectRun = process.argv[1] && (
  process.argv[1].endsWith('index.js') || process.argv[1].endsWith('server.js')
);
if (isDirectRun || !process.env.ELECTRON_APP) {
  startBackend();
}

export default app;
