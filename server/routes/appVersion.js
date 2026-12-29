const express = require('express');
const fs = require('fs');
const path = require('path');

const router = express.Router();

const VERSION_FILE = path.join(__dirname, '..', 'app-version.json');
const APK_CANDIDATE_PATHS = [
  path.resolve(__dirname, '..', '..', 'client', 'dist', 'downloads', 'Ours-latest.apk'),
  path.resolve(__dirname, '..', '..', 'client', 'public', 'downloads', 'Ours-latest.apk'),
  path.resolve(__dirname, '..', 'downloads', 'Ours-latest.apk')
];

function resolveApkPath() {
  for (const candidate of APK_CANDIDATE_PATHS) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // keep checking
    }
  }
  return null;
}

function readVersionManifest() {
  const fallback = {
    appName: 'Ours',
    webVersion: '2026.12.29-v38',
    apkVersionCode: 1,
    apkVersionName: '1.0.0',
    releaseNotes: 'Ours Android app connected to cPanel.'
  };
  try {
    const raw = fs.readFileSync(VERSION_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

router.get('/version', (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.set('Pragma', 'no-cache');

  const manifest = readVersionManifest();
  const apkPath = resolveApkPath();
  let apkSizeBytes = 0;
  let apkUpdatedAt = null;

  if (apkPath) {
    try {
      const stat = fs.statSync(apkPath);
      apkSizeBytes = stat.size;
      apkUpdatedAt = stat.mtime.toISOString();
    } catch {
      // ignore stat errors
    }
  }

  res.json({
    appName: manifest.appName || 'Ours',
    webVersion: String(manifest.webVersion || '1'),
    apkVersionCode: Number(manifest.apkVersionCode) || 1,
    apkVersionName: String(manifest.apkVersionName || '1.0.0'),
    releaseNotes: String(manifest.releaseNotes || ''),
    apkAvailable: Boolean(apkPath && apkSizeBytes > 0),
    apkSizeBytes,
    apkUpdatedAt,
    apkDownloadUrl: '/downloads/Ours-latest.apk'
  });
});

router.resolveApkPath = resolveApkPath;

module.exports = router;
