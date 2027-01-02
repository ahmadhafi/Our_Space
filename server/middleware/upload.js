/**
 * Upload Middleware — Multer memory storage with strict MIME allowlist,
 * magic-byte content verification (blocks SVG/HTML/script spoofing), and size validation.
 * Buffers are persisted to local disk by server/services/storage.js
 */

const multer = require('multer');
const path = require('path');

// File size limits in bytes
const SIZE_LIMITS = {
  image: 10 * 1024 * 1024,   // 10MB
  video: 50 * 1024 * 1024,   // 50MB
  audio: 20 * 1024 * 1024    // 20MB
};

// Explicitly forbidden active/markup types (XSS vectors)
const BLOCKED_MIMES = new Set([
  'image/svg+xml',
  'text/html',
  'application/xhtml+xml',
  'application/xml',
  'text/xml',
  'application/javascript',
  'text/javascript'
]);

const BLOCKED_EXTS = new Set(['.svg', '.svgz', '.html', '.htm', '.xhtml', '.xml', '.js', '.mjs', '.php']);

// Strict safe MIME type allowlist
const MIME_MAP = {
  'image/jpeg': 'image',
  'image/jpg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'image/heic': 'image',
  'image/heif': 'image',
  'image/avif': 'image',
  'video/mp4': 'video',
  'video/webm': 'video',
  'video/quicktime': 'video',
  'video/3gpp': 'video',
  'audio/mp4': 'audio',
  'audio/x-m4a': 'audio',
  'audio/m4a': 'audio',
  'audio/aac': 'audio',
  'audio/mpeg': 'audio',
  'audio/mp3': 'audio',
  'audio/wav': 'audio',
  'audio/wave': 'audio',
  'audio/x-wav': 'audio',
  'audio/webm': 'audio',
  'audio/ogg': 'audio',
  'application/ogg': 'audio'
};

function getMediaType(mimetype, originalname = '') {
  const ext = path.extname(originalname || '').toLowerCase();
  if (BLOCKED_EXTS.has(ext)) return null;

  if (mimetype) {
    const baseType = mimetype.split(';')[0].trim().toLowerCase();
    if (BLOCKED_MIMES.has(baseType)) return null;
    if (MIME_MAP[baseType]) return MIME_MAP[baseType];
    if (baseType === 'application/octet-stream') {
      // Allow extension fallback only for generic binary stream from mobile browsers
    } else {
      return null;
    }
  }

  if (['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif', '.avif'].includes(ext)) return 'image';
  if (['.mp4', '.webm', '.mov', '.3gp'].includes(ext)) return 'video';
  if (['.mp3', '.wav', '.m4a', '.aac', '.ogg'].includes(ext)) return 'audio';
  return null;
}

/**
 * Verifies leading file magic bytes match authentic image/video/audio binary signatures
 * and rejects disguised HTML/SVG/XML/script payloads.
 */
function hasValidMediaSignature(buffer, mediaType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;

  // Reject leading markup / script signatures regardless of declared MIME
  const headText = buffer.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<script') ||
    headText.startsWith('<?php')
  ) {
    return false;
  }

  const b0 = buffer[0];
  const b1 = buffer[1];
  const b2 = buffer[2];
  const b3 = buffer[3];

  const isPng = b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47;
  const isJpeg = b0 === 0xff && b1 === 0xd8 && b2 === 0xff;
  const isGif = b0 === 0x47 && b1 === 0x49 && b2 === 0x46 && b3 === 0x38;
  const isRiff = b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46;
  const isWebp = isRiff && buffer.length >= 12 && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  const isWav = isRiff && buffer.length >= 12 && buffer.subarray(8, 12).toString('ascii') === 'WAVE';
  const isFtyp = buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp'; // HEIC/HEIF/AVIF/MP4/MOV/M4A/3GP
  const isEbml = b0 === 0x1a && b1 === 0x45 && b2 === 0xdf && b3 === 0xa3; // WebM/MKV
  const isOgg = b0 === 0x4f && b1 === 0x67 && b2 === 0x67 && b3 === 0x53; // Ogg
  const isId3 = b0 === 0x49 && b1 === 0x44 && b2 === 0x33; // MP3 ID3
  const isMp3OrAacFrame = b0 === 0xff && (b1 & 0xe0) === 0xe0; // MPEG/ADTS sync word

  if (mediaType === 'image') {
    return isPng || isJpeg || isGif || isWebp || isFtyp;
  }
  if (mediaType === 'video') {
    return isFtyp || isEbml || isOgg;
  }
  if (mediaType === 'audio') {
    return isId3 || isMp3OrAacFrame || isWav || isOgg || isEbml || isFtyp;
  }
  return false;
}

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const mediaType = getMediaType(file.mimetype, file.originalname);
  if (!mediaType) {
    cb(new Error(`File type ${file.mimetype || path.extname(file.originalname)} is not allowed`), false);
    return;
  }
  file.mediaType = mediaType;
  cb(null, true);
};

// Create multer instance with max file size (use the largest limit; per-file checks done in route)
const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max (video), per-type checked in route
    files: 10 // Max 10 files per request
  }
});

// Middleware to check individual file sizes & magic-byte signatures after upload
function validateFileSizes(req, res, next) {
  const files = req.files ? req.files : (req.file ? [req.file] : []);
  if (files.length === 0) {
    return next();
  }

  for (const file of files) {
    const mediaType = getMediaType(file.mimetype, file.originalname);
    if (!mediaType) {
      return res.status(400).json({ error: `File type for "${file.originalname}" is not allowed` });
    }

    if (file.buffer && !hasValidMediaSignature(file.buffer, mediaType)) {
      return res.status(400).json({
        error: `File "${file.originalname}" failed content verification (invalid or spoofed ${mediaType} signature)`
      });
    }

    const limit = SIZE_LIMITS[mediaType];
    if (file.size > limit) {
      const limitMB = Math.round(limit / (1024 * 1024));
      const fileMB = (file.size / (1024 * 1024)).toFixed(1);
      return res.status(413).json({
        error: `File "${file.originalname}" (${fileMB}MB) exceeds the ${limitMB}MB limit for ${mediaType} files`
      });
    }
  }
  next();
}

module.exports = { upload, validateFileSizes, getMediaType, hasValidMediaSignature, SIZE_LIMITS };
