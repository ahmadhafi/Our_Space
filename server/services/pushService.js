const crypto = require('crypto');
const webpush = require('web-push');
const { getDb } = require('../db/connection');

// Matched default VAPID Key pair (can be overridden via environment variables)
const DEFAULT_VAPID_PUBLIC_KEY = 'BFMWVaZT-_NryxHQgVCXZqJzcRxmrdgdyKqP1rXZmCoa0W4zVQSCb9IJZrRIKPqqYbfjgJLOjOkBwZOe5ng4CmE';
const DEFAULT_VAPID_PRIVATE_KEY = 'V7q1iERNYgXTuhfYSTud-8gB53qmURaBEYiN7nMEVb8';

function cleanEnv(val) {
  if (!val) return '';
  return String(val).trim().replace(/^['"]|['"]$/g, '').trim();
}

function isValidVapidPair(pub, priv) {
  try {
    const pubBuf = Buffer.from(pub, 'base64url');
    const privBuf = Buffer.from(priv, 'base64url');
    if (pubBuf.length !== 65 || pubBuf[0] !== 0x04 || privBuf.length !== 32) {
      return false;
    }
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.setPrivateKey(privBuf);
    return ecdh.getPublicKey().equals(pubBuf);
  } catch {
    return false;
  }
}

const envPub = cleanEnv(process.env.VAPID_PUBLIC_KEY);
const envPriv = cleanEnv(process.env.VAPID_PRIVATE_KEY);
const envEmail = cleanEnv(process.env.VAPID_EMAIL);

let VAPID_PUBLIC_KEY = DEFAULT_VAPID_PUBLIC_KEY;
let VAPID_PRIVATE_KEY = DEFAULT_VAPID_PRIVATE_KEY;

if (envPub && envPriv) {
  if (isValidVapidPair(envPub, envPriv)) {
    VAPID_PUBLIC_KEY = envPub;
    VAPID_PRIVATE_KEY = envPriv;
  } else {
    console.warn('[Push] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY in environment are invalid or mismatched. Falling back to matched default pair.');
  }
} else if (envPub || envPriv) {
  console.warn('[Push] Only one of VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY is set. Both must be set together. Falling back to matched default pair.');
}

const VAPID_EMAIL = (envEmail && (envEmail.startsWith('mailto:') || envEmail.startsWith('https://')))
  ? envEmail
  : (envEmail && envEmail.includes('@') ? `mailto:${envEmail}` : 'mailto:admin@ourverse.my.id');

try {
  webpush.setVapidDetails(VAPID_EMAIL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
} catch (err) {
  console.error('Failed to configure web-push VAPID details:', err);
}

/**
 * Get active VAPID public key
 */
function getVapidPublicKey() {
  return VAPID_PUBLIC_KEY;
}

/**
 * Normalize image/icon URLs for push notifications
 */
function formatPushMediaUrl(url) {
  if (!url) return '/icon-192.png';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  if (url.startsWith('/')) return url;
  return `/uploads/${url}`;
}

const VALID_PREF_CATEGORIES = new Set(['chat', 'posts', 'stories', 'finance', 'wedding', 'reminders']);

function inferCategory(url, title, explicitCategory) {
  if (explicitCategory && (VALID_PREF_CATEGORIES.has(explicitCategory) || explicitCategory === 'system')) {
    return explicitCategory;
  }
  const u = String(url || '').toLowerCase();
  const t = String(title || '').toLowerCase();
  if (u.startsWith('/chat') || t.includes('message') || t.includes('chat')) return 'chat';
  if (t.includes('reminder') || t.includes('due')) return 'reminders';
  if (u.startsWith('/wedding') || t.includes('wedding') || t.includes('rsvp') || t.includes('vendor')) return 'wedding';
  if (u.startsWith('/finance') || t.includes('finance') || t.includes('investment')) return 'finance';
  if (t.includes('story') || t.includes('stories')) return 'stories';
  if (u.startsWith('/post') || u === '/' || t.includes('post') || t.includes('comment') || t.includes('like')) return 'posts';
  return 'system';
}

/**
 * Send push notification to a specific user (and log in the in-app Notification Center)
 */
async function sendPushToUser(userId, { title, body, icon = '/icon-192.png', url = '/', badge = '/badge-96.png', tag, category, skipInbox = false, isCall = false, callId = null, callType = null }) {
  if (!userId) return { sentCount: 0, failCount: 0, totalSubscriptions: 0 };

  try {
    const db = getDb();
    const resolvedCategory = inferCategory(url, title, category);

    // 1. Check user's granular notification preferences (default: all enabled)
    let pushAllowed = true;
    if (!skipInbox && VALID_PREF_CATEGORIES.has(resolvedCategory)) {
      try {
        const { rows: prefRows } = await db.query(
          `SELECT "${resolvedCategory}" AS allowed FROM notification_prefs WHERE user_id = $1`,
          [userId]
        );
        if (prefRows.length > 0 && prefRows[0].allowed === false) {
          pushAllowed = false;
        }
      } catch {
        pushAllowed = true;
      }
    }

    // 2. Always persist to the in-app Notification Center unless explicitly skipped (e.g. test ping)
    if (!skipInbox && pushAllowed) {
      try {
        await db.query(
          `INSERT INTO notifications (user_id, category, title, body, url)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            userId,
            resolvedCategory,
            String(title || 'Ours ✨').slice(0, 140),
            String(body || 'You have a new update').slice(0, 400),
            String(url || '/').slice(0, 255)
          ]
        );
      } catch (inboxErr) {
        console.warn('[Push] Notification inbox save note:', inboxErr.message);
      }
    }

    if (!pushAllowed) {
      return {
        sentCount: 0,
        failCount: 0,
        totalSubscriptions: 0,
        mutedByPreference: true,
        category: resolvedCategory
      };
    }

    const { rows: subscriptions } = await db.query(
      'SELECT id, subscription FROM push_subscriptions WHERE user_id = $1',
      [userId]
    );

    if (!subscriptions || subscriptions.length === 0) {
      return {
        sentCount: 0,
        failCount: 0,
        totalSubscriptions: 0,
        message: 'No push subscriptions registered for this user'
      };
    }

    const cleanIcon = formatPushMediaUrl(icon);
    const cleanBadge = formatPushMediaUrl(badge);

    // Fetch unread message count for app icon badge indicator
    let badgeCount = 1;
    try {
      const { rows: unreadRows } = await db.query(
        'SELECT COUNT(*)::int as count FROM messages WHERE receiver_id = $1 AND is_read = false',
        [userId]
      );
      const totalUnread = unreadRows[0]?.count || 0;
      badgeCount = Math.max(1, totalUnread);
    } catch (e) {
      badgeCount = 1;
    }

    const payload = JSON.stringify({
      title: title || 'Ours ✨',
      body: body || 'You have a new update',
      icon: cleanIcon,
      badge: cleanBadge,
      url,
      tag: tag || `ourspace-${Date.now()}`,
      badgeCount,
      isCall: Boolean(isCall),
      callId,
      callType
    });

    const pushOptions = {
      TTL: isCall ? 60 : 86400, // calls expire after 60s
      urgency: 'high',
      headers: {
        'Urgency': 'high'
      }
    };

    const errors = [];
    const results = await Promise.allSettled(
      subscriptions.map(async (sub) => {
        try {
          const pushSubscription = typeof sub.subscription === 'string'
            ? JSON.parse(sub.subscription)
            : sub.subscription;
          await webpush.sendNotification(pushSubscription, payload, pushOptions);
        } catch (pushErr) {
          const statusCode = pushErr.statusCode;
          const errMsg = String(pushErr.body || pushErr.message || '');
          errors.push({ statusCode: statusCode || null, message: errMsg.slice(0, 160) });
          // Clean up expired, unregistered, or VAPID-mismatched subscriptions
          if (
            statusCode === 410 ||
            statusCode === 404 ||
            statusCode === 401 ||
            (statusCode === 400 && /NotRegistered|InvalidRegistration|VapidPkHashMismatch|BadJwtToken/i.test(errMsg)) ||
            (statusCode === 403 && /Vapid|mismatch|Unauthorized/i.test(errMsg))
          ) {
            console.warn(`Cleaning up stale/invalid push subscription id ${sub.id}: ${statusCode} - ${errMsg}`);
            await db.query('DELETE FROM push_subscriptions WHERE id = $1', [sub.id]);
          }
          throw pushErr;
        }
      })
    );

    const sentCount = results.filter(r => r.status === 'fulfilled').length;
    const failCount = results.filter(r => r.status === 'rejected').length;

    return {
      sentCount,
      failCount,
      totalSubscriptions: subscriptions.length,
      errors
    };
  } catch (err) {
    console.error(`Error sending push notification to user ${userId}:`, err);
    return {
      sentCount: 0,
      failCount: 0,
      totalSubscriptions: 0,
      error: err.message
    };
  }
}

/**
 * Send push notification to partner (the other user in the couple app)
 */
async function sendPushToPartner(senderId, notificationData) {
  try {
    const db = getDb();
    const { rows: users } = await db.query(
      'SELECT id FROM users WHERE id != $1 LIMIT 1',
      [senderId]
    );

    if (users.length > 0) {
      const partnerId = users[0].id;
      return await sendPushToUser(partnerId, notificationData);
    }
  } catch (err) {
    console.error('Error sending push to partner:', err);
  }
}

module.exports = {
  getVapidPublicKey,
  sendPushToUser,
  sendPushToPartner,
  isValidVapidPair
};
