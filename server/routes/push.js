const express = require('express');
const router = express.Router();
const { getDb } = require('../db/connection');
const { authenticateToken } = require('../middleware/auth');
const { getVapidPublicKey, sendPushToUser } = require('../services/pushService');

// Public endpoint to retrieve active VAPID public key
router.get('/vapid-public-key', (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({ publicKey: getVapidPublicKey() });
});

router.use(authenticateToken);

// Check push subscription status for authenticated user
router.get('/status', async (req, res) => {
  try {
    const db = getDb();
    const { rows: subscriptions } = await db.query(
      'SELECT id, subscription, created_at FROM push_subscriptions WHERE user_id = $1',
      [req.user.id]
    );

    const targetEndpoint = req.query.endpoint;
    let isCurrentDeviceRegistered = false;

    const parsedSubscriptions = subscriptions.map(row => {
      try {
        const parsed = typeof row.subscription === 'string' ? JSON.parse(row.subscription) : row.subscription;
        if (targetEndpoint && parsed.endpoint === targetEndpoint) {
          isCurrentDeviceRegistered = true;
        }
        return {
          id: row.id,
          endpoint: parsed.endpoint ? parsed.endpoint.slice(0, 45) + '...' : 'unknown',
          created_at: row.created_at
        };
      } catch (e) {
        return { id: row.id, endpoint: 'corrupted', created_at: row.created_at };
      }
    });

    res.json({
      hasSubscription: subscriptions.length > 0,
      totalDevices: subscriptions.length,
      isCurrentDeviceRegistered: targetEndpoint ? isCurrentDeviceRegistered : (subscriptions.length > 0),
      devices: parsedSubscriptions
    });
  } catch (error) {
    console.error('Error checking push status:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Subscribe to push notifications
router.post('/subscribe', async (req, res) => {
  const subscription = req.body;
  if (
    !subscription ||
    typeof subscription.endpoint !== 'string' ||
    !subscription.endpoint.startsWith('https://') ||
    !subscription.keys?.p256dh ||
    !subscription.keys?.auth
  ) {
    return res.status(400).json({ error: 'Invalid push subscription object (requires HTTPS endpoint and encryption keys).' });
  }

  try {
    const db = getDb();
    const subString = JSON.stringify({
      endpoint: subscription.endpoint,
      expirationTime: subscription.expirationTime ?? null,
      keys: {
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth
      }
    });

    // Cleanly delete any existing record with the exact same endpoint for this user
    const { rows: existing } = await db.query(
      'SELECT id, subscription FROM push_subscriptions WHERE user_id = $1',
      [req.user.id]
    );
    for (const row of existing) {
      try {
        const parsed = typeof row.subscription === 'string' ? JSON.parse(row.subscription) : row.subscription;
        if (parsed?.endpoint === subscription.endpoint) {
          await db.query('DELETE FROM push_subscriptions WHERE id = $1', [row.id]);
        }
      } catch (e) {
        // Corrupted entry cleanup
        await db.query('DELETE FROM push_subscriptions WHERE id = $1', [row.id]);
      }
    }

    // Insert new subscription
    await db.query(
      'INSERT INTO push_subscriptions (user_id, subscription) VALUES ($1, $2)',
      [req.user.id, subString]
    );

    res.status(201).json({ message: 'Push subscription registered successfully.' });
  } catch (error) {
    console.error('Error saving push subscription:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Test push notification endpoint for the authenticated user
router.post('/test', async (req, res) => {
  try {
    const result = await sendPushToUser(req.user.id, {
      title: 'Ours ✨',
      body: `Push notifications are active for ${req.user.display_name || req.user.username}!`,
      url: '/',
      category: 'system',
      skipInbox: true
    });

    if (!result || result.totalSubscriptions === 0) {
      return res.status(400).json({
        error: 'No push subscriptions found for this account. Tap "Re-sync Device" to register your phone.',
        diagnostics: result
      });
    }

    if (result.sentCount === 0 && result.failCount > 0) {
      const firstErr = result.errors?.[0];
      return res.status(502).json({
        error: `Push delivery failed on ${result.failCount} device(s)${firstErr ? ` (${firstErr.statusCode || 'err'}: ${firstErr.message})` : ''}. Stale subscriptions were cleaned up — tap "Re-sync Device".`,
        diagnostics: result
      });
    }

    res.json({
      message: `Test notification sent to ${result.sentCount} device(s)!`,
      diagnostics: result
    });
  } catch (error) {
    console.error('Test push error:', error);
    res.status(500).json({ error: 'Failed to send test push: ' + error.message });
  }
});

// Unsubscribe
router.post('/unsubscribe', async (req, res) => {
  const { endpoint } = req.body;
  try {
    const db = getDb();
    if (endpoint) {
      const { rows: existing } = await db.query(
        'SELECT id, subscription FROM push_subscriptions WHERE user_id = $1',
        [req.user.id]
      );
      for (const row of existing) {
        try {
          const parsed = typeof row.subscription === 'string' ? JSON.parse(row.subscription) : row.subscription;
          if (parsed?.endpoint === endpoint) {
            await db.query('DELETE FROM push_subscriptions WHERE id = $1', [row.id]);
          }
        } catch (e) {
          console.warn('[Push] Skipping malformed subscription row during unsubscribe:', row.id, e.message);
        }
      }
    } else {
      await db.query(
        'DELETE FROM push_subscriptions WHERE user_id = $1',
        [req.user.id]
      );
    }
    res.json({ message: 'Unsubscribed from push notifications.' });
  } catch (error) {
    console.error('Error unsubscribing:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── In-App Notification Center ──

router.get('/notifications', async (req, res) => {
  try {
    const db = getDb();
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '40', 10) || 40));
    const [listRes, unreadRes] = await Promise.all([
      db.query(
        `SELECT id, category, title, body, url, is_read, created_at
         FROM notifications
         WHERE user_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT $2`,
        [req.user.id, limit]
      ),
      db.query(
        'SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = FALSE',
        [req.user.id]
      )
    ]);
    res.json({
      notifications: listRes.rows,
      unreadCount: unreadRes.rows[0]?.count || 0
    });
  } catch (error) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.patch('/notifications/:id/read', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid notification id' });
  }
  try {
    const db = getDb();
    const { rows } = await db.query(
      'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2 RETURNING id, is_read',
      [id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Notification not found' });
    res.json({ notification: rows[0] });
  } catch (error) {
    console.error('Error marking notification read:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/notifications/read-all', async (req, res) => {
  try {
    const db = getDb();
    await db.query(
      'UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE',
      [req.user.id]
    );
    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    console.error('Error marking all notifications read:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── Granular Notification Preferences ──

const DEFAULT_PREFS = {
  chat: true,
  posts: true,
  stories: true,
  finance: true,
  wedding: true,
  reminders: true
};

router.get('/preferences', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(
      'SELECT chat, posts, stories, finance, wedding, reminders FROM notification_prefs WHERE user_id = $1',
      [req.user.id]
    );
    res.json({ preferences: rows.length > 0 ? rows[0] : { ...DEFAULT_PREFS } });
  } catch (error) {
    console.error('Error fetching notification prefs:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.put('/preferences', async (req, res) => {
  try {
    const db = getDb();
    const { rows: curRows } = await db.query(
      'SELECT chat, posts, stories, finance, wedding, reminders FROM notification_prefs WHERE user_id = $1',
      [req.user.id]
    );
    const cur = curRows.length > 0 ? curRows[0] : { ...DEFAULT_PREFS };
    const next = {
      chat: req.body.chat !== undefined ? Boolean(req.body.chat) : Boolean(cur.chat),
      posts: req.body.posts !== undefined ? Boolean(req.body.posts) : Boolean(cur.posts),
      stories: req.body.stories !== undefined ? Boolean(req.body.stories) : Boolean(cur.stories),
      finance: req.body.finance !== undefined ? Boolean(req.body.finance) : Boolean(cur.finance),
      wedding: req.body.wedding !== undefined ? Boolean(req.body.wedding) : Boolean(cur.wedding),
      reminders: req.body.reminders !== undefined ? Boolean(req.body.reminders) : Boolean(cur.reminders)
    };
    const { rows } = await db.query(
      `INSERT INTO notification_prefs (user_id, chat, posts, stories, finance, wedding, reminders, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         chat = EXCLUDED.chat,
         posts = EXCLUDED.posts,
         stories = EXCLUDED.stories,
         finance = EXCLUDED.finance,
         wedding = EXCLUDED.wedding,
         reminders = EXCLUDED.reminders,
         updated_at = NOW()
       RETURNING chat, posts, stories, finance, wedding, reminders`,
      [req.user.id, next.chat, next.posts, next.stories, next.finance, next.wedding, next.reminders]
    );
    res.json({ preferences: rows[0] });
  } catch (error) {
    console.error('Error updating notification prefs:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
