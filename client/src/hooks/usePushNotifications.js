import { useState, useEffect, useCallback } from 'react';
import { apiGet, apiPost } from './useApi';
import { useLanguage } from '../i18n';

// Shared in-flight lock so Layout background sync & ProfilePage never race pushManager.subscribe()
let inFlightSubscribe = null;

// Helper to convert base64url VAPID key to Uint8Array and validate P-256 uncompressed format
export function urlBase64ToUint8Array(base64String) {
  const cleaned = String(base64String || '').trim().replace(/^['"]|['"]$/g, '');
  const padding = '='.repeat((4 - (cleaned.length % 4)) % 4);
  const base64 = (cleaned + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  if (outputArray.length !== 65 || outputArray[0] !== 0x04) {
    throw new Error('Server returned an invalid VAPID public key.');
  }
  return outputArray;
}

function keysEqual(a, b) {
  if (!a || !b) return false;
  const arrA = a instanceof Uint8Array ? a : new Uint8Array(a);
  const arrB = b instanceof Uint8Array ? b : new Uint8Array(b);
  if (arrA.length !== arrB.length) return false;
  for (let i = 0; i < arrA.length; i++) {
    if (arrA[i] !== arrB[i]) return false;
  }
  return true;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isBraveBrowser() {
  try {
    return typeof navigator !== 'undefined' && navigator.brave && typeof navigator.brave.isBrave === 'function';
  } catch {
    return false;
  }
}

function isIosNonStandalone() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const isStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone === true;
  return !isStandalone;
}

/**
 * Ensures /sw.js is registered & active (with timeout so it never hangs indefinitely).
 */
export async function getActiveServiceWorkerRegistration(timeoutMs = 8000) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    throw new Error('Service Worker is not supported on this browser.');
  }

  let registration = await navigator.serviceWorker.getRegistration('/');
  if (!registration) {
    registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  }

  if (registration.active) {
    return registration;
  }

  const readyPromise = navigator.serviceWorker.ready;
  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('Service Worker activation timed out. Please refresh the page.')), timeoutMs)
  );
  return await Promise.race([readyPromise, timeoutPromise]);
}

/**
 * Builds a helpful bilingual error message for push service failures.
 */
async function formatPushError(err, lang) {
  const isId = lang === 'id';
  const raw = String(err?.message || err || '');

  if (/push service error/i.test(raw) || (err?.name === 'AbortError' && /registration/i.test(raw))) {
    let brave = false;
    try {
      if (isBraveBrowser()) brave = await navigator.brave.isBrave();
    } catch {
      brave = false;
    }

    if (brave) {
      return isId
        ? 'Browser Brave memblokir layanan push. Buka Pengaturan Brave → Privasi & Keamanan → aktifkan "Gunakan layanan Google untuk pesan push", lalu coba lagi.'
        : 'Brave Browser is blocking push messaging. Open Brave Settings → Privacy & Security → enable "Use Google services for push messaging", then try again.';
    }

    if (isIosNonStandalone()) {
      return isId
        ? 'Di iPhone/iPad, notifikasi hanya aktif setelah aplikasi dipasang ke Layar Utama (Share → Tambahkan ke Layar Utama), lalu buka dari ikon tersebut.'
        : 'On iPhone/iPad, push notifications only work after installing the app to your Home Screen (Share → Add to Home Screen) and opening it from there.';
    }

    return isId
      ? 'Layanan push gagal terhubung (push service error). Pastikan: (1) Bukan mode Incognito/Privat, (2) Koneksi/VPN/Private DNS/AdGuard tidak memblokir fcm.googleapis.com, (3) Browser mendukung Google Play Services, lalu coba lagi.'
      : 'Push service could not register this device (push service error). Please check: (1) Not in Incognito/Private mode, (2) VPN/Private DNS/AdGuard is not blocking fcm.googleapis.com, (3) Browser has active Google Play Services / push support, then try again.';
  }

  return raw || (isId ? 'Gagal mengaktifkan notifikasi push.' : 'Failed to enable push notifications.');
}

/**
 * Serialized, retry-safe push subscription helper (prevents race conditions between Layout & ProfilePage).
 */
export async function ensurePushSubscription({ forceRefresh = false } = {}) {
  if (inFlightSubscribe) {
    return await inFlightSubscribe;
  }

  inFlightSubscribe = (async () => {
    // 1. Ensure active Service Worker
    let registration = await getActiveServiceWorkerRegistration();

    // 2. Fetch and validate active VAPID public key from server
    const { publicKey } = await apiGet('/api/push/vapid-public-key');
    if (!publicKey) {
      throw new Error('VAPID public key not found on server.');
    }
    const convertedVapidKey = urlBase64ToUint8Array(publicKey);

    // 3. Reuse existing subscription only if it matches the active server VAPID key
    let subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      const existingKey = subscription.options?.applicationServerKey;
      const keyMismatch = existingKey ? !keysEqual(existingKey, convertedVapidKey) : false;
      if (forceRefresh || keyMismatch) {
        try {
          await subscription.unsubscribe();
        } catch (unsubErr) {
          console.warn('Unsubscribe before re-subscribe note:', unsubErr);
        }
        subscription = null;
      }
    }

    // 4. Subscribe with automatic retry + clean recovery on AbortError ("push service error")
    if (!subscription) {
      let lastErr = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: convertedVapidKey
          });
          lastErr = null;
          break;
        } catch (subErr) {
          lastErr = subErr;
          const isAbort = subErr?.name === 'AbortError' || /push service error/i.test(String(subErr?.message || ''));
          if (!isAbort || attempt === 3) {
            break;
          }
          // Try cleaning any zombie subscription & refreshing SW before retrying
          try {
            const stale = await registration.pushManager.getSubscription();
            if (stale) await stale.unsubscribe();
          } catch {
            // ignore
          }
          if (attempt === 2) {
            try {
              await registration.update();
              registration = await getActiveServiceWorkerRegistration();
            } catch {
              // ignore
            }
          }
          await sleep(450 * attempt);
        }
      }
      if (lastErr) {
        throw lastErr;
      }
    }

    // 5. Register subscription on server
    await apiPost('/api/push/subscribe', subscription.toJSON ? subscription.toJSON() : subscription);
    return subscription;
  })();

  try {
    return await inFlightSubscribe;
  } finally {
    inFlightSubscribe = null;
  }
}

export function usePushNotifications() {
  const { lang } = useLanguage();
  const [isSupported, setIsSupported] = useState(false);
  const [permission, setPermission] = useState('default');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isDeviceRegisteredOnServer, setIsDeviceRegisteredOnServer] = useState(false);
  const [deviceCount, setDeviceCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Check support & current subscription on device and server
  const checkStatus = useCallback(async () => {
    if (typeof window === 'undefined') return;

    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    setIsSupported(supported);

    if (!supported) return;

    setPermission(Notification.permission);

    try {
      const registration = await getActiveServiceWorkerRegistration(5000);
      const subscription = await registration.pushManager.getSubscription();
      setIsSubscribed(!!subscription);

      if (subscription?.endpoint) {
        const status = await apiGet(`/api/push/status?endpoint=${encodeURIComponent(subscription.endpoint)}`);
        setIsDeviceRegisteredOnServer(!!status.isCurrentDeviceRegistered);
        setDeviceCount(status.totalDevices || 0);
      } else {
        const status = await apiGet('/api/push/status');
        setIsDeviceRegisteredOnServer(false);
        setDeviceCount(status.totalDevices || 0);
      }
    } catch (err) {
      console.warn('Error checking push status:', err);
    }
  }, []);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  // Subscribe user to push notifications (with optional force refresh)
  const subscribeUser = async (forceRefresh = false) => {
    if (!isSupported) {
      setError(
        isIosNonStandalone()
          ? (lang === 'id'
              ? 'Di iPhone/iPad, pasang aplikasi ke Layar Utama terlebih dahulu (Share → Tambahkan ke Layar Utama), lalu aktifkan notifikasi dari ikon tersebut.'
              : 'On iPhone/iPad, install the app to your Home Screen first (Share → Add to Home Screen), then enable notifications from there.')
          : (lang === 'id'
              ? 'Browser ini tidak mendukung notifikasi push.'
              : 'Push notifications are not supported on this browser.')
      );
      return false;
    }

    setLoading(true);
    setError(null);

    try {
      let perm = Notification.permission;
      if (perm !== 'granted') {
        perm = await Notification.requestPermission();
        setPermission(perm);
      }

      if (perm !== 'granted') {
        throw new Error(
          lang === 'id'
            ? 'Izin notifikasi ditolak. Aktifkan izin notifikasi di pengaturan browser / HP Anda.'
            : 'Notification permission was denied. Please allow notifications in your browser / device settings.'
        );
      }

      await ensurePushSubscription({ forceRefresh });
      setIsSubscribed(true);
      setIsDeviceRegisteredOnServer(true);
      await checkStatus();
      return true;
    } catch (err) {
      console.error('Failed to subscribe to push notifications:', err);
      const friendly = await formatPushError(err, lang);
      setError(friendly);
      return false;
    } finally {
      setLoading(false);
    }
  };

  // Re-sync this device (guarantees fresh subscription with active VAPID key)
  const resyncDevice = async () => {
    return await subscribeUser(true);
  };

  // Auto-sync subscription in background if permission is already granted
  const syncSubscription = async () => {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator) || !('Notification' in window) || !('PushManager' in window)) return;
    if (Notification.permission !== 'granted') return;

    try {
      await ensurePushSubscription({ forceRefresh: false });
      setIsSubscribed(true);
      setIsDeviceRegisteredOnServer(true);
    } catch (err) {
      console.warn('Silent background push sync error:', err);
    }
  };

  // Unsubscribe user
  const unsubscribeUser = async () => {
    setLoading(true);
    setError(null);

    try {
      const registration = await getActiveServiceWorkerRegistration(5000);
      const subscription = await registration.pushManager.getSubscription();

      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();
        await apiPost('/api/push/unsubscribe', { endpoint });
      }

      setIsSubscribed(false);
      setIsDeviceRegisteredOnServer(false);
      await checkStatus();
      return true;
    } catch (err) {
      console.error('Failed to unsubscribe:', err);
      setError(err.message || (lang === 'id' ? 'Gagal mematikan notifikasi.' : 'Failed to unsubscribe.'));
      return false;
    } finally {
      setLoading(false);
    }
  };

  // Trigger test notification
  const sendTestNotification = async () => {
    setError(null);
    try {
      const res = await apiPost('/api/push/test', {});
      return { success: true, message: res.message || (lang === 'id' ? 'Notifikasi tes terkirim!' : 'Test notification sent!') };
    } catch (err) {
      console.error('Failed to send test push:', err);
      const errMsg = err.message || (lang === 'id' ? 'Gagal mengirim notifikasi tes.' : 'Failed to send test push.');
      setError(errMsg);
      return { success: false, message: errMsg };
    }
  };

  return {
    isSupported,
    permission,
    isSubscribed,
    isDeviceRegisteredOnServer,
    deviceCount,
    loading,
    error,
    subscribeUser,
    resyncDevice,
    syncSubscription,
    unsubscribeUser,
    sendTestNotification,
    checkStatus
  };
}
