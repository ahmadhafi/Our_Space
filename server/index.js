/**
 * Our Space — Express API Server
 * Entry point: loads middleware, mounts routes, handles errors
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const express = require('express');
const compression = require('compression');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { getDb, ensureInitialized } = require('./db/connection');

const app = express();
const PORT = process.env.PORT || 3001;

// ── Compression & Security ──
app.use(compression());
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'same-origin' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: process.env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'blob:'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      mediaSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: ["'self'", 'https:', 'blob:', 'data:'],
      workerSrc: ["'self'", 'blob:'],
      frameAncestors: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"]
    }
  }
}));
app.use((req, res, next) => {
  res.setHeader(
    'Permissions-Policy',
    'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), interest-cohort=()'
  );
  next();
});

// ── Strict CORS Allowlist ──
const allowedOrigins = [
  'https://ourverse.my.id',
  'https://www.ourverse.my.id',
  process.env.CORS_ORIGIN,
  ...(process.env.NODE_ENV !== 'production'
    ? ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:3001']
    : [])
].filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    // Allow same-origin / server-to-server / native PWA requests with no Origin header
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
      return callback(null, true);
    }

    return callback(new Error('Origin not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin']
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// ── Body Parsing ──
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(cookieParser());

// ── Trust proxy (behind LiteSpeed / Apache / Nginx) ──
app.set('trust proxy', 1);

// ── Initialize Database ──
app.use('/api', async (req, res, next) => {
  try {
    await ensureInitialized();
    next();
  } catch (err) {
    console.error('Database initialization failed:', err);
    res.status(500).json({ error: `DB Init failed: ${err.message}` });
  }
});

// ── Private Authenticated Uploads (blocks anonymous public access to couple photos/pricelists) ──
const fs = require('fs');
const jwt = require('jsonwebtoken');
const uploadsPath = process.env.UPLOADS_PATH || path.join(__dirname, '..', 'uploads');
try {
  if (!fs.existsSync(uploadsPath)) {
    fs.mkdirSync(uploadsPath, { recursive: true });
  }
} catch (e) {
  console.warn('[Our Space] Uploads directory note:', e.message);
}

async function authenticateUploadAccess(req, res, next) {
  const accessToken = req.cookies?.access_token;
  if (accessToken) {
    try {
      jwt.verify(accessToken, process.env.JWT_SECRET);
      return next();
    } catch {
      // Fall through to refresh_token check so <img> tags stay visible even if 15m access token just ticked over
    }
  }

  const refreshToken = req.cookies?.refresh_token;
  if (refreshToken) {
    try {
      await ensureInitialized();
      const db = getDb();
      const { rows } = await db.query(
        'SELECT id FROM refresh_tokens WHERE token = $1 AND expires_at > NOW() LIMIT 1',
        [refreshToken]
      );
      if (rows.length > 0) return next();
    } catch {
      // deny below
    }
  }

  return res.status(401).json({ error: 'Authentication required to access private media' });
}

const uploadStaticOpts = {
  maxAge: '1h',
  etag: true,
  setHeaders: (res, filePath) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (filePath.toLowerCase().endsWith('.html') || filePath.toLowerCase().endsWith('.svg')) {
      res.setHeader('Content-Disposition', 'attachment');
    }
  }
};

const serverUploadsPath = path.join(__dirname, 'uploads');
app.use('/uploads', authenticateUploadAccess, express.static(uploadsPath, uploadStaticOpts));
app.use('/uploads', authenticateUploadAccess, express.static(serverUploadsPath, uploadStaticOpts));

// ── API Routes ──
app.use('/api/auth', require('./routes/auth'));
app.use('/api/posts', require('./routes/posts'));
app.use('/api/finance', require('./routes/finance'));
app.use('/api/profile', require('./routes/profile'));
app.use('/api/activity', require('./routes/activity'));
app.use('/api/stories', require('./routes/stories'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/push', require('./routes/push'));
app.use('/api/wedding', require('./routes/wedding'));
app.use('/api/investments', require('./routes/investments'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/public/rsvp', require('./routes/publicRsvp'));
app.use('/api/public/wo', require('./routes/publicWo'));
app.use('/api/search', require('./routes/search'));
app.use('/api/calls', require('./routes/calls'));
const appVersionRouter = require('./routes/appVersion');
app.use('/api/app', appVersionRouter);

// ── Health Check ──
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    deployment: 'cpanel',
    version: '2.0.0-wedding',
    timestamp: new Date().toISOString()
  });
});

// ── Android APK Direct Download (never cached so cPanel updates take effect immediately) ──
app.get('/downloads/Ours-latest.apk', (req, res) => {
  const apkPath = appVersionRouter.resolveApkPath();
  if (!apkPath) {
    return res.status(404).json({ error: 'Android APK not built yet on server.' });
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="Ours-latest.apk"');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.sendFile(apkPath);
});

// ── Serve Client Build (production) ──
const clientBuildPath = path.resolve(__dirname, '..', 'client', 'dist');
app.use(express.static(clientBuildPath, {
  maxAge: '1y',
  immutable: true,
  setHeaders: (res, filePath) => {
    if (
      filePath.endsWith('.html') ||
      filePath.endsWith('sw.js') ||
      filePath.endsWith('manifest.json') ||
      filePath.endsWith('.apk')
    ) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
  }
}));

// ── 404 Handler ──
app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// ── SPA Fallback — serve index.html for all non-API routes ──
app.get('*', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.sendFile(path.join(clientBuildPath, 'index.html'));
});

// ── Global Error Handler ──
app.use((err, req, res, next) => {
  // Multer file size error
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: 'File too large. Maximum sizes: images 10MB, videos 50MB, audio 20MB'
    });
  }

  // Multer file type error
  if (err.message && err.message.includes('File type')) {
    return res.status(400).json({ error: err.message });
  }

  // Multer too many files
  if (err.code === 'LIMIT_FILE_COUNT') {
    return res.status(400).json({ error: 'Too many files. Maximum 10 files per upload.' });
  }

  // CORS error
  if (err.message && err.message.includes('CORS')) {
    return res.status(403).json({ error: 'Cross-origin request blocked' });
  }

  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ── Start Server & Fail-Safe Schedulers (skip in test environment) ──
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`[Our Space] Server running on port ${PORT}`);
    console.log(`[Our Space] Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`[Our Space] Uploads dir: ${uploadsPath}`);
    ensureInitialized()
      .then(() => {
        const { startSchedulers } = require('./services/backupService');
        startSchedulers(getDb);
      })
      .catch((err) => console.warn('[Our Space] Scheduler init note:', err.message));
  });
}

module.exports = app;
