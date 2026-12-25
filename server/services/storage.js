/**
 * Local Persistent Storage Service (cPanel / Node.js)
 * Stores uploaded media files on persistent local disk under ./uploads (or UPLOADS_PATH).
 */

const fs = require('fs');
const path = require('path');

// Determine uploads directory on disk
const uploadsDir = process.env.UPLOADS_PATH || path.join(__dirname, '..', '..', 'uploads');

// Ensure base upload directory exists
try {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
} catch (e) {
  console.warn('[Storage] Uploads directory creation note:', e.message);
}

/**
 * Save an uploaded file buffer to local disk.
 * @param {string} folder - subfolder e.g. 'posts', 'stories', 'avatars', 'chat'
 * @param {string} originalName - original filename
 * @param {Buffer} buffer - file content buffer
 * @returns {Promise<string>} - relative path (e.g. 'posts/123-file.jpg')
 */
async function saveMedia(folder, originalName, buffer) {
  const safeFolder = String(folder || 'misc').replace(/[^a-zA-Z0-9_-]/g, '');
  const baseDir = path.resolve(uploadsDir);
  const targetDir = path.resolve(baseDir, safeFolder);
  if (!targetDir.startsWith(baseDir + path.sep) && targetDir !== baseDir) {
    throw new Error('Invalid upload folder');
  }
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const rawExt = path.extname(originalName || '').toLowerCase();
  const ext = /^\.[a-z0-9]{1,8}$/.test(rawExt) ? rawExt : '.jpg';
  const base = path.basename(originalName || 'file', rawExt).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'file';
  const filename = `${Date.now()}-${base}${ext}`;
  const filePath = path.resolve(targetDir, filename);
  if (!filePath.startsWith(targetDir + path.sep)) {
    throw new Error('Invalid upload filename');
  }

  await fs.promises.writeFile(filePath, buffer);

  // Return relative path: 'posts/1715000-photo.jpg'
  // client getMediaUrl resolves this to '/uploads/posts/1715000-photo.jpg'
  return `${safeFolder}/${filename}`;
}

/**
 * Delete a media file from local disk with strict path traversal guard.
 * @param {string} filePathRel
 */
async function deleteMedia(filePathRel) {
  if (!filePathRel || filePathRel.startsWith('http')) return;

  try {
    const cleanRelPath = String(filePathRel).replace(/^\/?uploads\//, '');
    const baseDir = path.resolve(uploadsDir);
    const fullPath = path.resolve(baseDir, cleanRelPath);
    if (!fullPath.startsWith(baseDir + path.sep)) {
      console.warn('[Storage] Blocked path traversal delete attempt:', filePathRel);
      return;
    }
    if (fs.existsSync(fullPath)) {
      await fs.promises.unlink(fullPath);
    }
  } catch (err) {
    console.error('[Storage] Local delete error:', err.message);
  }
}

module.exports = {
  saveMedia,
  deleteMedia,
  uploadsDir
};
