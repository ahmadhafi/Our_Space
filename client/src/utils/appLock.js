/**
 * Per-device App Lock PIN helper (salted SHA-256 via Web Crypto API, stored only in localStorage).
 * Never stores plaintext PINs and never locks out other devices.
 */

const STORAGE_KEY = 'ourspace_applock_v1';
const LAST_BACKUP_KEY = 'ourspace_last_backup_at';

function randomSaltHex() {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(input) {
  const data = new TextEncoder().encode(input);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuf), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic hash only for non-HTTPS localhost contexts
  let h = 2166136261;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i];
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16)}`;
}

export function getAppLockConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.enabled || !parsed.hash || !parsed.salt) return null;
    return {
      enabled: true,
      hash: parsed.hash,
      salt: parsed.salt,
      length: Number(parsed.length) || 4,
      timeoutMs: Number(parsed.timeoutMs ?? 60000)
    };
  } catch {
    return null;
  }
}

export function isAppLockEnabled() {
  return Boolean(getAppLockConfig()?.enabled);
}

export async function enableAppLock(pin, timeoutMs = 60000) {
  const clean = String(pin || '').replace(/\D/g, '');
  if (clean.length < 4 || clean.length > 6) {
    throw new Error('PIN must be 4–6 digits');
  }
  const salt = randomSaltHex();
  const hash = await sha256Hex(`${salt}:${clean}`);
  const payload = {
    enabled: true,
    salt,
    hash,
    length: clean.length,
    timeoutMs: Number(timeoutMs) >= 0 ? Number(timeoutMs) : 60000
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  window.dispatchEvent(new Event('ourspace-applock-changed'));
  return payload;
}

export function updateAppLockTimeout(timeoutMs) {
  const cfg = getAppLockConfig();
  if (!cfg) return;
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ ...cfg, timeoutMs: Number(timeoutMs) >= 0 ? Number(timeoutMs) : 60000 })
  );
  window.dispatchEvent(new Event('ourspace-applock-changed'));
}

export function disableAppLock() {
  localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event('ourspace-applock-changed'));
}

export async function verifyAppLockPin(pin) {
  const cfg = getAppLockConfig();
  if (!cfg) return true;
  const clean = String(pin || '').replace(/\D/g, '');
  const hash = await sha256Hex(`${cfg.salt}:${clean}`);
  return hash === cfg.hash;
}

// ─── Weekly Backup Reminder Tracking ───────────────────────────────────────
export function markLocalBackupNow() {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString());
    window.dispatchEvent(new Event('ourspace-backup-changed'));
  } catch {
    // ignore storage errors
  }
}

export function getLastLocalBackupAt() {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY) || null;
  } catch {
    return null;
  }
}

export function isWeeklyBackupDue(serverLatestIso = null) {
  const localIso = getLastLocalBackupAt();
  const times = [localIso, serverLatestIso]
    .filter(Boolean)
    .map((s) => new Date(s).getTime())
    .filter((t) => Number.isFinite(t));
  if (times.length === 0) return true;
  const newest = Math.max(...times);
  return Date.now() - newest > 7 * 24 * 60 * 60 * 1000;
}
