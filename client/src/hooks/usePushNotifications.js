import { useState, useEffect, useCallback } from 'react';
import { apiGet, apiPost } from './useApi';
import { useLanguage } from '../i18n';

// Shared in-flight lock so Layout background sync & ProfilePage never race pushManager.subscribe()
let inFlightSubscribe = null;

// Pre-fetched cache so subscribeUser() stays inside the user tap gesture (critical for iOS & Android Chrome)
let cachedVapidBytes = null;
let cachedRegistration = null;

const ANDROID_NOTIF_DISABLED_KEY = 'ours_android_notif_disabled';

export function getNativeAndroidBridge() {
  if (typeof window === 'undefined') return null;
  const bridge = window.OursAndroid;
  if (bridge && typeof bridge.showNotification === 'function') {
    return bridge;
  }
  return null;
}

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

function isIosDevice() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isIosNonStandalone() {
  if (!isIosDevice()) return false;
  const isStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone === true;
  return !isStandalone;
}

function waitForServiceWorkerActive(registration, timeoutMs = 8000) {
  if (registration?.active) {
    return Promise.resolve(registration);
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Service Worker activation timed out. Please refresh the page.'));
    }, timeoutMs);

    const worker = registration?.installing || registration?.waiting;
    if (worker) {
      const onStateChange = () => {
        if (worker.state === 'activated' || registration.active) {
          clearTimeout(timer);
          worker.removeEventListener('statechange', onStateChange);
          resolve(registration);
        } else if (worker.state === 'redundant') {
          clearTimeout(timer);
          worker.removeEventListener('statechange', onStateChange);
          navigator.serviceWorker.ready.then(resolve).catch(reject);
        }
      };
      worker.addEventListener('statechange', onStateChange);
    }

    navigator.serviceWorker.ready
      .then((readyReg) => {
        clearTimeout(timer);
        resolve(readyReg);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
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
    registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none'
    });
  }

  const activeReg = await waitForServiceWorkerActive(registration, timeoutMs);
  cachedRegistration = activeReg;
  return activeReg;
}

/**
 * Full Service Worker reset — repairs corrupted Chromium/WebView push database entries
 * that otherwise keep throwing "AbortError: Registration failed - push service error".
 */
async function resetServiceWorkerRegistration(timeoutMs = 8000) {
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) {
    try {
      const staleSub = await existing.pushManager.getSubscription();
      if (staleSub) await staleSub.unsubscribe();
    } catch {
      // ignore stale unsubscribe failure
    }
    try {
      await existing.unregister();
    } catch {
      // ignore unregister error
    }
  }
  cachedRegistration = null;
  await sleep(250);
  const fresh = await navigator.serviceWorker.register('/sw.js', {
    scope: '/',
    updateViaCache: 'none'
  });
  const activeFresh = await waitForServiceWorkerActive(fresh, timeoutMs);
  cachedRegistration = activeFresh;
  return activeFresh;
}

async function fetchVapidBytes(forceRefresh = false) {
  if (!forceRefresh && cachedVapidBytes) {
    return cachedVapidBytes;
  }
  const { publicKey } = await apiGet('/api/push/vapid-public-key');
  if (!publicKey) {
    throw new Error('VAPID public key not found on server.');
  }
  const bytes = urlBase64ToUint8Array(publicKey);
  cachedVapidBytes = bytes;
  return bytes;
}

/**
 * Builds a helpful bilingual error message for push service failures.
 */
async function formatPushError(err, lang) {
  const isId = lang === 'id';
  const raw = String(err?.message || err || '');
  const diag = err?.name && raw && !raw.includes(err.name) ? ` [${err.name}: ${raw}]` : (raw ? ` [${raw}]` : '');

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

    if (isIosDevice()) {
      return isId
        ? `Layanan Apple Push menolak registrasi sementara${diag}. Tutup paksa aplikasi Ours lalu buka ulang dari ikon Layar Utama, atau pastikan iOS Settings → Notifications → Ours aktif.`
        : `Apple Push service rejected registration temporarily${diag}. Force-close the Ours Home Screen app, reopen it, and ensure iOS Settings → Notifications → Ours is allowed.`;
    }

    return isId
      ? `Browser gagal terhubung ke layanan push Google/FCM${diag}. Solusi tercepat di Android: install aplikasi Android Ours (APK) di bawah agar notifikasi berjalan native tanpa FCM. Atau jika tetap di browser: matikan VPN/Private DNS/AdGuard sementara dan hindari mode Incognito.`
      : `Browser could not reach Google/FCM push service${diag}. Fastest fix on Android: install the Ours Android APK below for native notifications without FCM. Otherwise disable VPN/Private DNS/AdGuard temporarily and avoid Incognito mode.`;
  }

  return raw || (isId ? 'Gagal mengaktifkan notifikasi push.' : 'Failed to enable push notifications.');
}

/**
 * Safe background sync for Layout.jsx:
 * ONLY re-posts an ALREADY EXISTING push subscription to the server without ever
 * invoking pushManager.subscribe() outside of a user tap gesture.
 */
export async function syncExistingPushSubscription() {
  if (typeof window === 'undefined' || getNativeAndroidBridge()) return null;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return null;
  if (Notification.permission !== 'granted') return null;

  try {
    const [registration, vapidBytes] = await Promise.all([
      getActiveServiceWorkerRegistration(5000),
      fetchVapidBytes(false)
    ]);
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return null;

    const existingKey = subscription.options?.applicationServerKey;
    if (existingKey && !keysEqual(existingKey, vapidBytes)) {
      // Key rotated — let user tap Re-sync inside gesture rather than failing silently in background
      return null;
    }

    await apiPost('/api/push/subscribe', subscription.toJSON ? subscription.toJSON() : subscription);
    return subscription;
  } catch (err) {
    console.warn('Silent existing push sync note:', err?.message || err);
    return null;
  }
}

/**
 * Serialized, retry-safe push subscription helper with full SW reset recovery on push service error.
 */
export async function ensurePushSubscription({ forceRefresh = false } = {}) {
  if (inFlightSubscribe) {
    return await inFlightSubscribe;
  }

  inFlightSubscribe = (async () => {
    // 1. Use pre-fetched SW & VAPID key if ready so pushManager.subscribe() runs inside tap gesture
    let registration = !forceRefresh && cachedRegistration?.active
      ? cachedRegistration
      : await getActiveServiceWorkerRegistration();

    let convertedVapidKey = !forceRefresh && cachedVapidBytes
      ? cachedVapidBytes
      : await fetchVapidBytes(forceRefresh);

    // 2. Reuse existing subscription only if it matches the active server VAPID key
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

    // 3. Subscribe with automatic progressive recovery on AbortError ("push service error"):
    //    Attempt 1: Uint8Array key directly inside user gesture
    //    Attempt 2: Clean stale sub + SW update + ArrayBuffer key fallback
    //    Attempt 3: Full SW unregister -> fresh register('/sw.js', updateViaCache:'none') -> fresh VAPID -> subscribe
    if (!subscription) {
      let lastErr = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const appServerKey = attempt === 2 ? convertedVapidKey.buffer : convertedVapidKey;
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey
          });
          lastErr = null;
          break;
        } catch (subErr) {
          lastErr = subErr;
          const isAbort = subErr?.name === 'AbortError' || /push service error/i.test(String(subErr?.message || ''));
          if (!isAbort || attempt === 3) {
            break;
          }

          if (attempt === 1) {
            try {
              const stale = await registration.pushManager.getSubscription();
              if (stale) await stale.unsubscribe();
              await registration.update();
            } catch {
              // ignore
            }
            await sleep(300);
          } else if (attempt === 2) {
            try {
              convertedVapidKey = await fetchVapidBytes(true);
              registration = await resetServiceWorkerRegistration(8000);
            } catch (resetErr) {
              console.warn('SW full reset note:', resetErr?.message || resetErr);
            }
            await sleep(350);
          }
        }
      }
      if (lastErr) {
        throw lastErr;
      }
    }

    // 4. Register subscription on server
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
  const [isNativeAndroid, setIsNativeAndroid] = useState(false);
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

    // Native Ours Android APK mode: bypasses FCM / Google Play Services completely
    const androidBridge = getNativeAndroidBridge();
    if (androidBridge) {
      setIsNativeAndroid(true);
      setIsSupported(true);
      const disabledLocally = localStorage.getItem(ANDROID_NOTIF_DISABLED_KEY) === '1';
      let granted = true;
      try {
        if (typeof androidBridge.hasNotificationPermission === 'function') {
          granted = Boolean(androidBridge.hasNotificationPermission());
        }
      } catch {
        granted = true;
      }
      const active = granted && !disabledLocally;
      setPermission(granted ? 'granted' : 'default');
      setIsSubscribed(active);
      setIsDeviceRegisteredOnServer(active);
      try {
        const status = await apiGet('/api/push/status');
        setDeviceCount(Math.max(active ? 1 : 0, status.totalDevices || 0));
      } catch {
        setDeviceCount(active ? 1 : 0);
      }
      return;
    }

    setIsNativeAndroid(false);
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    setIsSupported(supported);

    if (!supported) return;

    setPermission(Notification.permission);

    try {
      // Warm up SW registration & VAPID key cache in parallel so subscribe tap stays inside user gesture
      const [registration] = await Promise.all([
        getActiveServiceWorkerRegistration(5000),
        fetchVapidBytes(false).catch(() => null)
      ]);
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
    if (typeof window === 'undefined') return;
    const onNativePerm = () => checkStatus();
    window.addEventListener('ours-android-notif-permission', onNativePerm);
    window.addEventListener('focus', onNativePerm);
    return () => {
      window.removeEventListener('ours-android-notif-permission', onNativePerm);
      window.removeEventListener('focus', onNativePerm);
    };
  }, [checkStatus]);

  // Subscribe user to push notifications (with optional force refresh)
  const subscribeUser = async (forceRefresh = false) => {
    const androidBridge = getNativeAndroidBridge();
    if (androidBridge) {
      setLoading(true);
      setError(null);
      try {
        localStorage.removeItem(ANDROID_NOTIF_DISABLED_KEY);
        let granted = typeof androidBridge.hasNotificationPermission === 'function'
          ? Boolean(androidBridge.hasNotificationPermission())
          : true;

        if (!granted && typeof androidBridge.requestNotificationPermission === 'function') {
          androidBridge.requestNotificationPermission();
          // Give Android permission dialog a brief tick; focus/event listener also re-checks automatically
          await sleep(400);
          granted = typeof androidBridge.hasNotificationPermission === 'function'
            ? Boolean(androidBridge.hasNotificationPermission())
            : true;
        }

        setPermission(granted ? 'granted' : 'default');
        setIsSubscribed(granted);
        setIsDeviceRegisteredOnServer(granted);
        if (granted) {
          setDeviceCount((c) => Math.max(1, c));
        }
        return granted;
      } catch (err) {
        setError(err?.message || (lang === 'id' ? 'Gagal mengaktifkan notifikasi Android.' : 'Failed to enable Android notifications.'));
        return false;
      } finally {
        setLoading(false);
      }
    }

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

  // Auto-sync existing subscription safely in background
  const syncSubscription = async () => {
    const sub = await syncExistingPushSubscription();
    if (sub) {
      setIsSubscribed(true);
      setIsDeviceRegisteredOnServer(true);
    }
  };

  // Unsubscribe user
  const unsubscribeUser = async () => {
    const androidBridge = getNativeAndroidBridge();
    if (androidBridge) {
      localStorage.setItem(ANDROID_NOTIF_DISABLED_KEY, '1');
      setIsSubscribed(false);
      setIsDeviceRegisteredOnServer(false);
      return true;
    }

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
    const androidBridge = getNativeAndroidBridge();
    if (androidBridge) {
      try {
        androidBridge.showNotification(
          'Ours ✨',
          lang === 'id'
            ? 'Notifikasi native Android Ours aktif dan berjalan lancar!'
            : 'Ours native Android notifications are active!',
          '/'
        );
        return {
          success: true,
          message: lang === 'id' ? 'Notifikasi native Android terkirim!' : 'Native Android notification sent!'
        };
      } catch (err) {
        const errMsg = err?.message || (lang === 'id' ? 'Gagal mengirim notifikasi Android.' : 'Failed to send Android notification.');
        setError(errMsg);
        return { success: false, message: errMsg };
      }
    }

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
    isNativeAndroid,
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
