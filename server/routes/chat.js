const express = require('express');
const router = express.Router();
const { getDb } = require('../db/connection');
const { requireAuth } = require('../middleware/auth');
const { upload, validateFileSizes } = require('../middleware/upload');
const { sendPushToUser } = require('../services/pushService');
const { saveMedia } = require('../services/storage');

const ALLOWED_REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🔥', '🙏', '🥰'];

function parseReactions(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// Get list of recent chats (users we've talked to)
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const myId = req.user.id;

    // Update current user's last_seen heartbeat
    await db.query('UPDATE users SET last_seen = NOW() WHERE id = $1', [myId]).catch(() => {});

    const result = await db.query(`
      SELECT 
        u.id, u.username, u.display_name, u.avatar, u.is_admin, u.last_seen,
        (u.typing_to = $1 AND u.typing_at > NOW() - INTERVAL '6 seconds') as is_typing,
        (
          SELECT json_build_object(
            'text', CASE WHEN m.is_deleted THEN 'This message was unsent' ELSE m.text END,
            'media_type', CASE WHEN m.is_deleted THEN NULL ELSE m.media_type END,
            'created_at', m.created_at,
            'sender_id', m.sender_id,
            'is_read', m.is_read,
            'is_deleted', m.is_deleted
          )
          FROM messages m 
          WHERE (m.sender_id = u.id AND m.receiver_id = $1) 
             OR (m.sender_id = $1 AND m.receiver_id = u.id)
          ORDER BY m.created_at DESC 
          LIMIT 1
        ) as latest_message,
        (
          SELECT count(*) 
          FROM messages m 
          WHERE m.sender_id = u.id AND m.receiver_id = $1 AND m.is_read = false
        ) as unread_count
      FROM users u
      WHERE u.id != $1
      ORDER BY u.id ASC
    `, [myId]);

    res.json({ chats: result.rows });
  } catch (err) {
    next(err);
  }
});

// Get chat history with a specific user (with optional ?q= search, reactions, replies, pins, presence)
router.get('/:userId', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const myId = req.user.id;
    const otherId = parseInt(req.params.userId, 10);
    const search = (req.query.q || '').trim();

    // Update heartbeat
    await db.query('UPDATE users SET last_seen = NOW() WHERE id = $1', [myId]).catch(() => {});

    // Fetch partner presence & typing state
    const { rows: partnerRows } = await db.query(
      `SELECT id, username, display_name, avatar, last_seen,
              (typing_to = $1 AND typing_at > NOW() - INTERVAL '6 seconds') AS is_typing
       FROM users WHERE id = $2`,
      [myId, otherId]
    );

    const params = [myId, otherId];
    let searchSql = '';
    if (search) {
      params.push(`%${search}%`);
      searchSql = ` AND m.is_deleted = FALSE AND LOWER(m.text) LIKE LOWER($3)`;
    }

    const result = await db.query(`
      SELECT
        m.*,
        rm.text AS reply_text,
        rm.media_type AS reply_media_type,
        rm.sender_id AS reply_sender_id,
        rm.is_deleted AS reply_is_deleted
      FROM messages m
      LEFT JOIN messages rm ON m.reply_to_message_id = rm.id
      WHERE ((m.sender_id = $1 AND m.receiver_id = $2)
         OR (m.sender_id = $2 AND m.receiver_id = $1))
         ${searchSql}
      ORDER BY m.created_at ASC
    `, params);

    const messages = result.rows.map(row => ({
      ...row,
      reactions: parseReactions(row.reactions)
    }));

    const pinned = messages.filter(m => m.is_pinned && !m.is_deleted);

    res.json({
      messages,
      pinned,
      partner: partnerRows[0] || null
    });
  } catch (err) {
    next(err);
  }
});

// Send typing heartbeat
router.post('/:userId/typing', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const otherId = parseInt(req.params.userId, 10);
    const isTyping = req.body?.typing !== false;
    await db.query(
      'UPDATE users SET typing_to = $1, typing_at = $2, last_seen = NOW() WHERE id = $3',
      [isTyping ? otherId : null, isTyping ? new Date().toISOString() : null, req.user.id]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Send a message to a specific user (supports text, media+caption, reply_to_message_id, story reply)
router.post('/:userId', requireAuth, upload.single('media'), validateFileSizes, async (req, res, next) => {
  try {
    const db = getDb();
    const myId = req.user.id;
    const otherId = parseInt(req.params.userId, 10);
    const { text, media_type, reply_to_story_url, reply_to_story_type, reply_to_message_id } = req.body;
    
    let file_path = null;
    if (req.file) {
      file_path = await saveMedia('chat', req.file.originalname, req.file.buffer);
    }

    const replyMsgId = reply_to_message_id ? parseInt(reply_to_message_id, 10) : null;

    const result = await db.query(`
      INSERT INTO messages (sender_id, receiver_id, text, media_type, file_path, reply_to_story_url, reply_to_story_type, reply_to_message_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `, [myId, otherId, text || '', media_type || null, file_path, reply_to_story_url || null, reply_to_story_type || null, replyMsgId]);

    // Clear typing indicator after sending
    await db.query('UPDATE users SET typing_to = NULL, typing_at = NULL, last_seen = NOW() WHERE id = $1', [myId]).catch(() => {});

    const inserted = result.rows[0];
    let replyMeta = {};
    if (replyMsgId) {
      const { rows: rm } = await db.query('SELECT text, media_type, sender_id, is_deleted FROM messages WHERE id = $1', [replyMsgId]);
      if (rm[0]) {
        replyMeta = {
          reply_text: rm[0].text,
          reply_media_type: rm[0].media_type,
          reply_sender_id: rm[0].sender_id,
          reply_is_deleted: rm[0].is_deleted
        };
      }
    }

    // Send push notification
    const avatarUrl = req.user.avatar ? (req.user.avatar.startsWith('http') ? req.user.avatar : `/uploads/${req.user.avatar}`) : '/app-icon.jpg';
    sendPushToUser(otherId, {
      title: `${req.user.display_name || req.user.username}`,
      body: text || (media_type ? `Sent a ${media_type}` : 'Sent an attachment'),
      icon: avatarUrl,
      url: `/chat/${myId}`
    }).catch(err => console.error('Chat push notification error:', err));

    res.status(201).json({
      message: {
        ...inserted,
        ...replyMeta,
        reactions: {}
      }
    });
  } catch (err) {
    next(err);
  }
});

// Toggle emoji reaction on a message
router.patch('/messages/:messageId/react', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const messageId = parseInt(req.params.messageId, 10);
    const { emoji } = req.body;

    if (!emoji || !ALLOWED_REACTIONS.includes(emoji)) {
      return res.status(400).json({ error: 'Invalid reaction emoji' });
    }

    const { rows } = await db.query('SELECT id, sender_id, receiver_id, reactions FROM messages WHERE id = $1', [messageId]);
    const msg = rows[0];
    if (!msg) return res.status(404).json({ error: 'Message not found' });
    if (msg.sender_id !== req.user.id && msg.receiver_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const reactions = parseReactions(msg.reactions);
    const list = Array.isArray(reactions[emoji]) ? reactions[emoji] : [];
    const idx = list.indexOf(req.user.id);
    if (idx >= 0) {
      list.splice(idx, 1);
      if (list.length === 0) delete reactions[emoji];
      else reactions[emoji] = list;
    } else {
      reactions[emoji] = [...list, req.user.id];
    }

    await db.query('UPDATE messages SET reactions = $1 WHERE id = $2', [JSON.stringify(reactions), messageId]);
    res.json({ id: messageId, reactions });
  } catch (err) {
    next(err);
  }
});

// Toggle pin on a message
router.patch('/messages/:messageId/pin', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const messageId = parseInt(req.params.messageId, 10);

    const { rows } = await db.query('SELECT id, sender_id, receiver_id, is_pinned, is_deleted FROM messages WHERE id = $1', [messageId]);
    const msg = rows[0];
    if (!msg || msg.is_deleted) return res.status(404).json({ error: 'Message not found' });
    if (msg.sender_id !== req.user.id && msg.receiver_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const nextPinned = !msg.is_pinned;
    await db.query('UPDATE messages SET is_pinned = $1 WHERE id = $2', [nextPinned, messageId]);
    res.json({ id: messageId, is_pinned: nextPinned });
  } catch (err) {
    next(err);
  }
});

// Unsend / soft-delete own message
router.delete('/messages/:messageId', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const messageId = parseInt(req.params.messageId, 10);

    const { rows } = await db.query('SELECT id, sender_id FROM messages WHERE id = $1', [messageId]);
    const msg = rows[0];
    if (!msg) return res.status(404).json({ error: 'Message not found' });
    if (msg.sender_id !== req.user.id && !req.user.is_admin) {
      return res.status(403).json({ error: 'You can only unsend your own messages' });
    }

    await db.query(
      "UPDATE messages SET is_deleted = TRUE, is_pinned = FALSE, text = '', file_path = NULL, media_type = NULL, reactions = '{}' WHERE id = $1",
      [messageId]
    );
    res.json({ id: messageId, deleted: true });
  } catch (err) {
    next(err);
  }
});

// Mark messages as read
router.put('/:userId/read', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const myId = req.user.id;
    const otherId = parseInt(req.params.userId, 10);
    
    await db.query(`
      UPDATE messages 
      SET is_read = true 
      WHERE sender_id = $1 AND receiver_id = $2 AND is_read = false
    `, [otherId, myId]);

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
