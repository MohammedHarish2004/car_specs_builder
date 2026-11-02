import express from 'express';
import cors from 'cors';
import path from 'path';
import { config } from './config.js';
import { getDatabase } from './db/database.js';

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

const app = express();

// Middlewares
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Static file serving for uploads (car images stored directly in uploads/)
app.use('/uploads', express.static(config.UPLOADS_DIR));
app.use('/uploads/colors', express.static(config.UPLOADS_DIR)); // Legacy compatibility alias

// Ensure database is initialized
getDatabase();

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

// Error handler
app.use((err, req, res, next) => {
  console.error('API Error:', err);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal Server Error',
  });
});

app.listen(config.PORT, () => {
  console.log(`Arabia One Server running on http://localhost:${config.PORT}`);
  console.log(`Database path: ${config.DB_PATH}`);
  console.log(`Uploads path: ${config.UPLOADS_DIR}`);
});
