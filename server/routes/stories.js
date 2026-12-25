const express = require('express');
const router = express.Router();
const { getDb } = require('../db/connection');
const { requireAuth } = require('../middleware/auth');
const { upload, validateFileSizes } = require('../middleware/upload');
const { sendPushToPartner } = require('../services/pushService');
const { saveMedia, deleteMedia } = require('../services/storage');
const fs = require('fs');

// Fetch all active stories with per-viewer seen status
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const viewerId = req.user.id;

    // Get stories that haven't expired, plus whether current user has viewed each story
    // and total view count from other users
    const result = await db.query(`
      SELECT
        s.*,
        u.username,
        u.display_name,
        u.avatar,
        sv.viewed_at,
        (
          SELECT COUNT(*)::int
          FROM story_views sv2
          WHERE sv2.story_id = s.id AND sv2.viewer_id != s.user_id
        ) AS partner_view_count
      FROM stories s
      JOIN users u ON s.user_id = u.id
      LEFT JOIN story_views sv ON sv.story_id = s.id AND sv.viewer_id = $1
      WHERE s.expires_at > NOW()
      ORDER BY s.created_at ASC
    `, [viewerId]);

    // Group stories by user
    const grouped = result.rows.reduce((acc, story) => {
      if (!acc[story.user_id]) {
        acc[story.user_id] = {
          user_id: story.user_id,
          username: story.username,
          display_name: story.display_name,
          avatar: story.avatar,
          stories: [],
          latest_at: story.created_at
        };
      }
      const viewed = Boolean(story.viewed_at);
      acc[story.user_id].stories.push({
        id: story.id,
        media_type: story.media_type,
        file_path: story.file_path,
        text_content: story.text_content,
        bg_color: story.bg_color,
        created_at: story.created_at,
        expires_at: story.expires_at,
        viewed,
        viewed_at: story.viewed_at || null,
        view_count: Number(story.partner_view_count || 0)
      });
      if (new Date(story.created_at) > new Date(acc[story.user_id].latest_at)) {
        acc[story.user_id].latest_at = story.created_at;
      }
      return acc;
    }, {});

    // Compute unseen_count & all_viewed, then sort unseen first (WhatsApp / IG style)
    const users = Object.values(grouped)
      .map((group) => {
        const unseenCount = group.stories.filter((s) => !s.viewed).length;
        return {
          ...group,
          unseen_count: unseenCount,
          all_viewed: group.stories.length > 0 && unseenCount === 0
        };
      })
      .sort((a, b) => {
        if (a.all_viewed !== b.all_viewed) return a.all_viewed ? 1 : -1;
        return new Date(b.latest_at) - new Date(a.latest_at);
      });

    res.json({ users });
  } catch (err) {
    next(err);
  }
});

// Mark a story as viewed by current user (idempotent)
router.post('/:id/view', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const storyId = parseInt(req.params.id, 10);
    if (!Number.isInteger(storyId) || storyId <= 0) {
      return res.status(400).json({ error: 'Invalid story ID' });
    }

    const exists = await db.query('SELECT id FROM stories WHERE id = $1', [storyId]);
    if (exists.rows.length === 0) {
      return res.status(404).json({ error: 'Story not found' });
    }

    await db.query(
      `INSERT INTO story_views (story_id, viewer_id, viewed_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (story_id, viewer_id) DO NOTHING`,
      [storyId, req.user.id]
    );

    res.json({ success: true, story_id: storyId, viewed: true });
  } catch (err) {
    next(err);
  }
});

// Create a new story
router.post('/', requireAuth, upload.single('media'), validateFileSizes, async (req, res, next) => {
  try {
    const db = await getDb();
    const { media_type, text_content, bg_color } = req.body;
    const user_id = req.user.id;
    let file_path = null;

    if (req.file) {
      file_path = await saveMedia('stories', req.file.originalname, req.file.buffer);
    }

    // Insert with expiration set to 24 hours from now
    const result = await db.query(`
      INSERT INTO stories (user_id, media_type, file_path, text_content, bg_color, expires_at)
      VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '24 hours')
      RETURNING *
    `, [user_id, media_type, file_path, text_content, bg_color]);

    // Log activity
    await db.query(`
      INSERT INTO activity_logs (user_id, action_type, description)
      VALUES ($1, 'STORY_CREATED', 'added a new story')
    `, [user_id]);

    sendPushToPartner(user_id, {
      title: 'Our Space 🌟',
      body: `${req.user.display_name || req.user.username} uploaded a new story`,
      url: '/'
    }).catch(err => console.error('Story push error:', err));

    res.status(201).json({ story: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Delete a story
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const { id } = req.params;
    
    // Check ownership or admin
    const check = await db.query('SELECT user_id, file_path FROM stories WHERE id = $1', [id]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Story not found' });
    
    if (check.rows[0].user_id !== req.user.id && !req.user.is_admin) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    await db.query('DELETE FROM stories WHERE id = $1', [id]);
    if (check.rows[0].file_path) {
      await deleteMedia(check.rows[0].file_path);
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
