/**
 * Profile Routes — User profile CRUD and theme settings
 * MODULE 3: Profile & Theme
 */

const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const { getDb } = require('../db/connection');
const { authenticateToken } = require('../middleware/auth');
const { upload, validateFileSizes } = require('../middleware/upload');
const { saveMedia, deleteMedia } = require('../services/storage');
const { sendPushToUser } = require('../services/pushService');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');

const VALID_PRESETS = ['sakura', 'lavender', 'mint', 'twilight', 'cute', 'custom'];
const USERNAME_CHANGE_COOLDOWN_DAYS = 30;

function getWibTodayIso(date = new Date()) {
  // Indonesia WIB = UTC+7 — resets cleanly at 00:00 WIB each day
  return new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString().split('T')[0];
}

function getUserInitial(username, displayName) {
  const u = String(username || '').toLowerCase();
  const d = String(displayName || '').toLowerCase();
  if (u.includes('hafi') || d.includes('hafi')) return 'H';
  if (u.includes('lila') || d.includes('lila')) return 'L';
  return (username || displayName || '?').trim().charAt(0).toUpperCase();
}

router.use(authenticateToken);

// GET /api/profile/mood — daily couple mood status (resets each calendar day at 00:00 WIB)
router.get('/mood', async (req, res) => {
  try {
    const db = getDb();
    const todayWib = getWibTodayIso();
    const [{ rows: users }, { rows: todayLogs }] = await Promise.all([
      db.query('SELECT id, username, display_name, avatar, mood_emoji, mood_text, mood_updated_at FROM users ORDER BY id ASC'),
      db.query('SELECT user_id, mood_emoji, mood_text, updated_at FROM daily_mood_logs WHERE mood_date = $1', [todayWib])
    ]);

    const logByUser = new Map(todayLogs.map((l) => [Number(l.user_id), l]));

    const moods = users.map((u) => {
      const log = logByUser.get(Number(u.id));
      const updatedWib = u.mood_updated_at ? getWibTodayIso(new Date(u.mood_updated_at)) : null;
      const fallbackFresh = Boolean(u.mood_emoji) && updatedWib === todayWib;
      const emoji = log ? log.mood_emoji : fallbackFresh ? u.mood_emoji : null;
      const text = log ? (log.mood_text || '') : fallbackFresh ? (u.mood_text || '') : '';
      const updatedAt = log ? log.updated_at : fallbackFresh ? u.mood_updated_at : null;

      return {
        id: u.id,
        username: u.username,
        display_name: u.display_name || u.username,
        initial: getUserInitial(u.username, u.display_name),
        avatar: u.avatar,
        is_me: u.id === req.user.id,
        mood_date: emoji ? todayWib : null,
        mood_emoji: emoji,
        mood_text: text,
        mood_updated_at: updatedAt
      };
    });
    res.json({ today: todayWib, moods });
  } catch (err) {
    console.error('Get couple mood error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/profile/mood/history — mood history for Shared Calendar (auto-synced with H & L initials)
router.get('/mood/history', async (req, res) => {
  try {
    const db = getDb();
    const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
      ? req.query.month
      : null;

    const { rows: users } = await db.query(
      'SELECT id, username, display_name, avatar, mood_emoji, mood_text, mood_updated_at FROM users ORDER BY id ASC'
    );

    // Ensure any mood already stored on users (e.g. set before daily_mood_logs existed) is synced into daily_mood_logs
    for (const u of users) {
      if (u.mood_emoji && u.mood_updated_at) {
        const moodDate = getWibTodayIso(new Date(u.mood_updated_at));
        await db.query(
          `INSERT INTO daily_mood_logs (user_id, mood_date, mood_emoji, mood_text, updated_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (user_id, mood_date) DO NOTHING`,
          [u.id, moodDate, u.mood_emoji, u.mood_text || '', u.mood_updated_at]
        ).catch(() => {});
      }
    }

    const logsRes = month
      ? await db.query(
          `SELECT l.id, l.user_id, l.mood_date, l.mood_emoji, l.mood_text, l.updated_at,
                  u.username, COALESCE(u.display_name, u.username) AS display_name, u.avatar
           FROM daily_mood_logs l
           JOIN users u ON l.user_id = u.id
           WHERE l.mood_date LIKE $1
           ORDER BY l.mood_date DESC, l.user_id ASC`,
          [`${month}-%`]
        )
      : await db.query(
          `SELECT l.id, l.user_id, l.mood_date, l.mood_emoji, l.mood_text, l.updated_at,
                  u.username, COALESCE(u.display_name, u.username) AS display_name, u.avatar
           FROM daily_mood_logs l
           JOIN users u ON l.user_id = u.id
           ORDER BY l.mood_date DESC, l.user_id ASC
           LIMIT 400`
        );

    const people = users.map((u) => ({
      id: u.id,
      username: u.username,
      display_name: u.display_name || u.username,
      initial: getUserInitial(u.username, u.display_name),
      avatar: u.avatar,
      is_me: u.id === req.user.id
    }));

    const logs = logsRes.rows.map((r) => ({
      ...r,
      initial: getUserInitial(r.username, r.display_name)
    }));

    res.json({
      today: getWibTodayIso(),
      people,
      logs
    });
  } catch (err) {
    console.error('Get mood history error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/profile/mood — update or clear own daily mood (and auto-sync into daily_mood_logs for Calendar)
router.put(
  '/mood',
  [
    body('mood_emoji').optional({ nullable: true }).isString().isLength({ max: 32 }),
    body('mood_text').optional({ nullable: true }).isString().isLength({ max: 80 }),
    body('mood_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/)
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    try {
      const db = getDb();
      const todayWib = getWibTodayIso();
      const targetDate = req.body.mood_date || todayWib;
      const emoji = req.body.mood_emoji ? String(req.body.mood_emoji).trim().slice(0, 32) : null;
      const text = emoji ? String(req.body.mood_text || '').trim().slice(0, 80) : '';
      const updatedAt = emoji ? new Date().toISOString() : null;

      if (targetDate === todayWib) {
        await db.query(
          'UPDATE users SET mood_emoji = $1, mood_text = $2, mood_updated_at = $3 WHERE id = $4',
          [emoji, text, updatedAt, req.user.id]
        );
      }

      if (emoji) {
        await db.query(
          `INSERT INTO daily_mood_logs (user_id, mood_date, mood_emoji, mood_text, updated_at)
           VALUES ($1, $2, $3, $4, NOW())
           ON CONFLICT (user_id, mood_date)
           DO UPDATE SET mood_emoji = EXCLUDED.mood_emoji, mood_text = EXCLUDED.mood_text, updated_at = NOW()`,
          [req.user.id, targetDate, emoji, text]
        );

        if (targetDate === todayWib) {
          const { rows: others } = await db.query('SELECT id FROM users WHERE id != $1', [req.user.id]);
          for (const other of others) {
            sendPushToUser(other.id, {
              title: `${req.user.display_name || req.user.username} ${emoji}`,
              body: text || 'Updated their daily mood',
              url: '/',
              category: 'stories'
            }).catch(() => {});
          }
        }
      } else {
        await db.query(
          'DELETE FROM daily_mood_logs WHERE user_id = $1 AND mood_date = $2',
          [req.user.id, targetDate]
        );
      }

      res.json({
        mood: {
          id: req.user.id,
          mood_date: targetDate,
          mood_emoji: emoji,
          mood_text: text,
          mood_updated_at: updatedAt
        }
      });
    } catch (err) {
      console.error('Update mood error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// GET /api/profile/:username
router.get('/:username',
  [param('username').trim().notEmpty()],
  async (req, res) => {
    try {
      const db = getDb();
      const { rows } = await db.query(
        'SELECT id, username, email, display_name, avatar, bio, link, join_date, last_username_change, theme_preset, accent_color, bg_color, split_ratio_percent, language FROM users WHERE username = $1',
        [req.params.username]
      );
      const user = rows[0];

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      res.json({
        profile: {
          ...user,
          is_owner: user.id === req.user.id
        }
      });
    } catch (err) {
      console.error('Get profile error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// GET /api/profile — get both users for partner display
router.get('/', async (req, res) => {
  try {
    const db = getDb();
    const { rows: users } = await db.query(
      'SELECT id, username, email, display_name, avatar, bio, link, join_date, language FROM users'
    );

    res.json({ users });
  } catch (err) {
    console.error('Get profiles error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/profile
router.put('/',
  upload.single('avatar'),
  validateFileSizes,
  [
    body('display_name').optional().trim().isLength({ min: 1, max: 50 }).withMessage('Display name must be 1-50 characters'),
    body('username').optional().trim().isLength({ min: 3, max: 30 }).withMessage('Username must be 3-30 characters')
      .matches(/^[a-zA-Z0-9_]+$/).withMessage('Username can only contain letters, numbers, and underscores'),
    body('email').optional({ checkFalsy: true }).trim().isEmail().withMessage('Please enter a valid email address'),
    body('bio').optional().trim().isLength({ max: 160 }).withMessage('Bio must be under 160 characters'),
    body('link').optional().trim().isLength({ max: 255 }).withMessage('Link must be under 255 characters'),
    body('split_ratio_percent').optional().isInt({ min: 0, max: 100 }).withMessage('Split ratio must be between 0 and 100'),
    body('language').optional().isIn(['en', 'id']).withMessage('Language must be en or id')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
      const currentUser = rows[0];
      
      if (!currentUser) {
        return res.status(404).json({ error: 'User not found' });
      }

      const updates = {};
      const changes = [];

      if (req.body.display_name !== undefined) {
        updates.display_name = req.body.display_name;
        changes.push('display name');
      }

      if (req.body.email !== undefined) {
        const cleanEmail = req.body.email.trim().toLowerCase() || null;
        if (cleanEmail) {
          const { rows: emailTaken } = await db.query(
            'SELECT id FROM users WHERE LOWER(email) = $1 AND id != $2',
            [cleanEmail, req.user.id]
          );
          if (emailTaken.length > 0) {
            return res.status(400).json({ error: 'Email is already used by another account' });
          }
        }
        updates.email = cleanEmail;
        changes.push('email');
      }

      if (req.body.bio !== undefined) {
        updates.bio = req.body.bio;
        changes.push('bio');
      }

      if (req.body.link !== undefined) {
        updates.link = req.body.link;
        changes.push('link');
      }

      if (req.body.split_ratio_percent !== undefined) {
        updates.split_ratio_percent = req.body.split_ratio_percent;
        changes.push('split ratio');
      }

      if (req.body.language !== undefined && ['en', 'id'].includes(req.body.language)) {
        updates.language = req.body.language;
        changes.push('language');
      }

      if (req.body.username && req.body.username !== currentUser.username) {
        const lastChange = new Date(currentUser.last_username_change);
        const now = new Date();
        const daysSinceChange = (now - lastChange) / (1000 * 60 * 60 * 24);

        if (daysSinceChange < USERNAME_CHANGE_COOLDOWN_DAYS) {
          const daysLeft = Math.ceil(USERNAME_CHANGE_COOLDOWN_DAYS - daysSinceChange);
          return res.status(400).json({
            error: `Username can only be changed once every 30 days. ${daysLeft} day(s) remaining.`
          });
        }

        const { rows: existing } = await db.query('SELECT id FROM users WHERE username = $1 AND id != $2', [req.body.username, req.user.id]);
        if (existing.length > 0) {
          return res.status(400).json({ error: 'Username is already taken' });
        }

        updates.username = req.body.username;
        updates.last_username_change = new Date().toISOString();
        changes.push('username');
      }

      if (req.file) {
        if (currentUser.avatar) {
          await deleteMedia(currentUser.avatar);
        }
        const avatarPath = await saveMedia('avatars', req.file.originalname, req.file.buffer);
        updates.avatar = avatarPath;
        changes.push('avatar');
      } else if (req.body.avatar_base64 && typeof req.body.avatar_base64 === 'string') {
        const matches = req.body.avatar_base64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!matches) {
          return res.status(400).json({ error: 'Invalid avatar image format' });
        }
        const mimeType = matches[1].toLowerCase();
        const buffer = Buffer.from(matches[2], 'base64');
        if (buffer.length > 10 * 1024 * 1024) {
          return res.status(413).json({ error: 'Avatar image exceeds 10MB limit' });
        }
        if (currentUser.avatar) {
          await deleteMedia(currentUser.avatar);
        }
        const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
        const avatarPath = await saveMedia('avatars', `avatar.${ext}`, buffer);
        updates.avatar = avatarPath;
        changes.push('avatar');
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'No changes provided' });
      }

      const setClauses = Object.keys(updates).map((key, index) => `${key} = $${index + 1}`).join(', ');
      const values = Object.values(updates);
      
      const now = new Date().toISOString();

      await db.query(`UPDATE users SET ${setClauses} WHERE id = $${values.length + 1}`, [...values, req.user.id]);

      await db.query(
        'INSERT INTO activity_logs (user_id, action_type, description, metadata, created_at) VALUES ($1, $2, $3, $4, $5)',
        [
          req.user.id,
          'PROFILE_UPDATED',
          `${updates.username || currentUser.username} updated profile: ${changes.join(', ')}`,
          JSON.stringify({ changes, updates: Object.keys(updates) }),
          now
        ]
      );

      const { rows: updatedRows } = await db.query(
        'SELECT id, username, email, display_name, avatar, bio, link, join_date, last_username_change, theme_preset, accent_color, bg_color, split_ratio_percent, language FROM users WHERE id = $1',
        [req.user.id]
      );
      const updatedUser = updatedRows[0];

      res.json({ profile: { ...updatedUser, is_owner: true } });
    } catch (err) {
      console.error('Update profile error:', err);
      if (req.file) { try { fs.unlinkSync(req.file.path); } catch (e) { /* ignore */ } }
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// PUT /api/profile/language
router.put('/language',
  [body('language').isIn(['en', 'id']).withMessage('Language must be en or id')],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }
    try {
      const db = getDb();
      const { language } = req.body;
      await db.query('UPDATE users SET language = $1 WHERE id = $2', [language, req.user.id]);
      res.json({ language });
    } catch (err) {
      console.error('Update language error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// PUT /api/profile/theme
router.put('/theme',
  [
    body('theme_preset').isIn(VALID_PRESETS).withMessage(`Preset must be one of: ${VALID_PRESETS.join(', ')}`),
    body('accent_color').matches(/^#[0-9a-fA-F]{6}$/).withMessage('Accent color must be a valid hex color'),
    body('bg_color').matches(/^#[0-9a-fA-F]{6}$/).withMessage('Background color must be a valid hex color')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { theme_preset, accent_color, bg_color } = req.body;
      const now = new Date().toISOString();

      await db.query(
        'UPDATE users SET theme_preset = $1, accent_color = $2, bg_color = $3 WHERE id = $4',
        [theme_preset, accent_color, bg_color, req.user.id]
      );

      await db.query(
        'INSERT INTO activity_logs (user_id, action_type, description, metadata, created_at) VALUES ($1, $2, $3, $4, $5)',
        [
          req.user.id,
          'THEME_CHANGED',
          `${req.user.username} changed theme to ${theme_preset}`,
          JSON.stringify({ theme_preset, accent_color, bg_color }),
          now
        ]
      );

      res.json({ theme: { theme_preset, accent_color, bg_color } });
    } catch (err) {
      console.error('Update theme error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// PUT /api/profile/password
router.put('/password',
  [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword').isLength({ min: 6 }).withMessage('New password must be at least 6 characters')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { rows } = await db.query('SELECT id, password_hash FROM users WHERE id = $1', [req.user.id]);
      const user = rows[0];
      
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const validPassword = await bcrypt.compare(req.body.currentPassword, user.password_hash);
      if (!validPassword) {
        return res.status(401).json({ error: 'Incorrect current password' });
      }

      const newPasswordHash = await bcrypt.hash(req.body.newPassword, 10);
      
      await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newPasswordHash, req.user.id]);
      await db.query('DELETE FROM refresh_tokens WHERE user_id = $1', [req.user.id]);

      res.json({ message: 'Password updated successfully' });
    } catch (err) {
      console.error('Update password error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

module.exports = router;
