const crypto = require('crypto');
const path = require('path');
const express = require('express');
const multer = require('multer');
const router = express.Router();
const { getDb } = require('../db/connection');
const { requireAuth } = require('../middleware/auth');
const { upload, validateFileSizes } = require('../middleware/upload');
const { sendPushToUser } = require('../services/pushService');
const { saveMedia, deleteMedia } = require('../services/storage');

const ALLOWED_STICKER_EXTS = new Set(['.png', '.webp', '.gif', '.jpg', '.jpeg']);
const stickerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    if ((ext && ALLOWED_STICKER_EXTS.has(ext)) || mime.startsWith('image/')) {
      return cb(null, true);
    }
    return cb(new Error('Only image/GIF/WebP stickers are allowed (max 5MB).'));
  }
});

const ALLOWED_DOC_EXTS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.csv', '.zip']);
const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'application/zip',
  'application/x-zip-compressed',
  'application/octet-stream'
]);

const chatDocUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext && ALLOWED_DOC_EXTS.has(ext) && ALLOWED_DOC_MIMES.has(file.mimetype || 'application/octet-stream')) {
      return cb(null, true);
    }
    return cb(new Error('File type not allowed. Permitted: PDF, Word, Excel, PowerPoint, TXT, CSV, ZIP (max 15MB).'));
  }
});

const VALID_COUPLE_CATS = new Set(['moment', 'reminder', 'reflection', 'appreciation', 'promise']);
const ALLOWED_REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🔥', '🙏', '🥰'];

function parseJsonSafe(raw, fallback = {}) {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function parseReactions(raw) {
  return parseJsonSafe(raw, {});
}

// ─── Custom Couple Stickers Library ────────────────────────────────────────
router.get('/stickers', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const { rows } = await db.query(
      `SELECT s.*, COALESCE(u.display_name, u.username, '') AS uploaded_by_name
       FROM chat_stickers s
       LEFT JOIN users u ON s.uploaded_by = u.id
       ORDER BY s.created_at DESC, s.id DESC
       LIMIT 120`
    );
    res.json({ stickers: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/stickers', requireAuth, stickerUpload.single('sticker'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Sticker image is required' });
    const db = getDb();
    const file_path = await saveMedia('stickers', req.file.originalname, req.file.buffer);
    const label = String(req.body?.label || '').trim().slice(0, 40);
    const { rows } = await db.query(
      `INSERT INTO chat_stickers (file_path, label, uploaded_by)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [file_path, label, req.user.id]
    );
    res.status(201).json({ sticker: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.delete('/stickers/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const stickerId = parseInt(req.params.id, 10);
    if (!Number.isInteger(stickerId) || stickerId <= 0) {
      return res.status(400).json({ error: 'Invalid sticker ID' });
    }
    const { rows } = await db.query('DELETE FROM chat_stickers WHERE id = $1 RETURNING *', [stickerId]);
    if (!rows.length) return res.status(404).json({ error: 'Sticker not found' });
    if (rows[0].file_path) {
      await deleteMedia(rows[0].file_path).catch(() => {});
    }
    res.json({ deleted: true, id: stickerId });
  } catch (err) {
    next(err);
  }
});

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
            'msg_kind', CASE WHEN m.is_deleted THEN 'text' ELSE COALESCE(m.msg_kind, 'text') END,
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
      msg_kind: row.msg_kind || 'text',
      meta_json: parseJsonSafe(row.meta_json, {}),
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

// Get partner contact profile + all stored chat media, documents, links, voice notes, pinned, calls & events
router.get('/:userId/profile-media', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const myId = req.user.id;
    const otherId = parseInt(req.params.userId, 10);
    if (!Number.isInteger(otherId) || otherId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const { rows: partnerRows } = await db.query(
      `SELECT id, username, display_name, avatar, bio, link, join_date, last_seen,
              (typing_to = $1 AND typing_at > NOW() - INTERVAL '6 seconds') AS is_typing
       FROM users WHERE id = $2`,
      [myId, otherId]
    );
    if (!partnerRows.length) {
      return res.status(404).json({ error: 'Partner not found' });
    }

    const { rows: allRows } = await db.query(
      `SELECT id, sender_id, receiver_id, text, media_type, file_path,
              is_pinned, msg_kind, meta_json, created_at
       FROM messages
       WHERE ((sender_id = $1 AND receiver_id = $2)
           OR (sender_id = $2 AND receiver_id = $1))
         AND is_deleted = FALSE
       ORDER BY created_at DESC`,
      [myId, otherId]
    );

    const media = [];
    const voice = [];
    const docs = [];
    const links = [];
    const pinned = [];
    const calls = [];
    const events = [];
    const stickers = [];
    const seenStickerPaths = new Set();
    const seenLinkKeys = new Set();
    const urlRegex = /https?:\/\/[^\s<>"')]+/gi;

    for (const row of allRows) {
      const meta = parseJsonSafe(row.meta_json, {});
      const kind = row.msg_kind || 'text';

      if (kind === 'sticker' && meta.file_path && stickers.length < 120) {
        seenStickerPaths.add(meta.file_path);
        stickers.push({
          id: `msg-${row.id}`,
          message_id: row.id,
          file_path: meta.file_path,
          label: meta.label || '',
          sender_id: row.sender_id,
          created_at: row.created_at
        });
      }

      if (row.file_path && (row.media_type === 'image' || row.media_type === 'video')) {
        if (media.length < 180) {
          media.push({
            id: row.id,
            media_type: row.media_type,
            file_path: row.file_path,
            text: row.text || '',
            sender_id: row.sender_id,
            created_at: row.created_at
          });
        }
      } else if (row.file_path && row.media_type === 'audio') {
        if (voice.length < 100) {
          voice.push({
            id: row.id,
            file_path: row.file_path,
            sender_id: row.sender_id,
            created_at: row.created_at
          });
        }
      } else if (row.file_path && (row.media_type === 'document' || kind === 'document')) {
        if (docs.length < 100) {
          docs.push({
            id: row.id,
            file_path: row.file_path,
            name: meta.name || row.text || 'Document',
            mime: meta.mime || '',
            size: Number(meta.size || 0),
            sender_id: row.sender_id,
            created_at: row.created_at
          });
        }
      }

      if (row.is_pinned) {
        pinned.push({
          id: row.id,
          text: row.text || '',
          media_type: row.media_type,
          msg_kind: kind,
          sender_id: row.sender_id,
          created_at: row.created_at
        });
      }

      if (kind === 'call' && calls.length < 60) {
        calls.push({
          id: row.id,
          meta_json: meta,
          sender_id: row.sender_id,
          created_at: row.created_at
        });
      }

      if (kind === 'event' && events.length < 60) {
        events.push({
          id: row.id,
          meta_json: meta,
          sender_id: row.sender_id,
          created_at: row.created_at
        });
      }

      if (kind === 'location' && meta.mapsUrl && /^https?:\/\//i.test(meta.mapsUrl)) {
        const key = `${row.id}:${meta.mapsUrl}`;
        if (!seenLinkKeys.has(key) && links.length < 120) {
          seenLinkKeys.add(key);
          links.push({
            id: row.id,
            url: meta.mapsUrl,
            label: meta.label || 'Google Maps',
            kind: 'location',
            sender_id: row.sender_id,
            created_at: row.created_at
          });
        }
      }

      if (row.text && typeof row.text === 'string' && kind !== 'call') {
        const matches = row.text.match(urlRegex);
        if (matches) {
          for (const rawUrl of matches) {
            const cleanUrl = rawUrl.replace(/[.,;!?]+$/, '');
            const key = `${row.id}:${cleanUrl}`;
            if (!seenLinkKeys.has(key) && links.length < 120) {
              seenLinkKeys.add(key);
              links.push({
                id: row.id,
                url: cleanUrl,
                label: row.text.slice(0, 120),
                kind: 'link',
                sender_id: row.sender_id,
                created_at: row.created_at
              });
            }
          }
        }
      }
    }

    // Also include saved couple stickers from chat_stickers library
    const { rows: libStickers } = await db.query(
      'SELECT id, file_path, label, uploaded_by, created_at FROM chat_stickers ORDER BY created_at DESC LIMIT 80'
    );
    for (const st of libStickers) {
      if (!seenStickerPaths.has(st.file_path) && stickers.length < 120) {
        seenStickerPaths.add(st.file_path);
        stickers.push({
          id: `lib-${st.id}`,
          sticker_id: st.id,
          file_path: st.file_path,
          label: st.label || '',
          sender_id: st.uploaded_by,
          created_at: st.created_at
        });
      }
    }

    res.json({
      partner: partnerRows[0],
      stats: {
        totalMessages: allRows.length,
        mediaCount: media.length,
        stickersCount: stickers.length,
        audioCount: voice.length,
        docsCount: docs.length,
        linksCount: links.length,
        pinnedCount: pinned.length,
        callsCount: calls.length,
        eventsCount: events.length
      },
      media,
      stickers,
      voice,
      docs,
      links,
      pinned,
      calls,
      events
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

// Send a document attachment (PDF, DOC, XLSX, etc.)
router.post('/:userId/document', requireAuth, chatDocUpload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No document file uploaded' });
    const db = getDb();
    const myId = req.user.id;
    const otherId = parseInt(req.params.userId, 10);
    const file_path = await saveMedia('chat', req.file.originalname, req.file.buffer);
    const meta = {
      name: String(req.file.originalname || 'Document').slice(0, 140),
      mime: String(req.file.mimetype || 'application/octet-stream').slice(0, 100),
      size: Number(req.file.size || 0)
    };
    const caption = String(req.body?.text || '').trim();
    const { rows } = await db.query(
      `INSERT INTO messages (sender_id, receiver_id, text, media_type, file_path, msg_kind, meta_json)
       VALUES ($1, $2, $3, 'document', $4, 'document', $5::jsonb)
       RETURNING *`,
      [myId, otherId, caption || meta.name, file_path, JSON.stringify(meta)]
    );

    const avatarUrl = req.user.avatar ? (req.user.avatar.startsWith('http') ? req.user.avatar : `/uploads/${req.user.avatar}`) : '/icon-192.png';
    sendPushToUser(otherId, {
      title: `${req.user.display_name || req.user.username}`,
      body: `📎 ${meta.name}`,
      icon: avatarUrl,
      url: `/chat/${myId}`,
      category: 'chat'
    }).catch(() => {});

    res.status(201).json({ message: { ...rows[0], meta_json: meta, reactions: {} } });
  } catch (err) {
    next(err);
  }
});

// Send rich WhatsApp-style messages: location, contact, poll, event (auto-synced to calendar!), or call
router.post('/:userId/rich', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const myId = req.user.id;
    const otherId = parseInt(req.params.userId, 10);
    const kind = String(req.body?.kind || '').trim();
    const payload = req.body?.payload || {};

    let text = '';
    let meta = {};
    let pushBody = '';

    if (kind === 'location') {
      const lat = Number(payload.lat);
      const lng = Number(payload.lng);
      const label = String(payload.label || '').trim().slice(0, 140);
      const manualUrl = String(payload.url || '').trim();
      const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
      const safeManual = /^https?:\/\//i.test(manualUrl) ? manualUrl.slice(0, 400) : '';
      if (!hasCoords && !safeManual) {
        return res.status(400).json({ error: 'Valid coordinates or Google Maps URL required' });
      }
      const mapsUrl = hasCoords
        ? `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`
        : safeManual;
      meta = { lat: hasCoords ? lat : null, lng: hasCoords ? lng : null, label: label || 'Shared Location', mapsUrl };
      text = meta.label;
      pushBody = `📍 ${meta.label}`;
    } else if (kind === 'contact') {
      const name = String(payload.name || '').trim().slice(0, 100);
      const phone = String(payload.phone || '').trim().slice(0, 40);
      if (!name || !phone) {
        return res.status(400).json({ error: 'Contact name and phone number are required' });
      }
      meta = { name, phone };
      text = `${name} (${phone})`;
      pushBody = `👤 ${name}`;
    } else if (kind === 'poll') {
      const question = String(payload.question || '').trim().slice(0, 180);
      const rawOpts = Array.isArray(payload.options) ? payload.options : [];
      const options = rawOpts
        .map((o) => String(o || '').trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 6);
      if (!question || options.length < 2) {
        return res.status(400).json({ error: 'Poll needs a question and at least 2 options' });
      }
      meta = { question, options, votes: {} };
      text = question;
      pushBody = `📊 Poll: ${question}`;
    } else if (kind === 'event') {
      const title = String(payload.title || '').trim().slice(0, 140);
      const event_date = String(payload.event_date || '').trim();
      const category = VALID_COUPLE_CATS.has(payload.category) ? payload.category : 'moment';
      const content = String(payload.content || '').trim().slice(0, 800);
      const is_pinned = Boolean(payload.is_pinned || category === 'reminder');
      if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(event_date)) {
        return res.status(400).json({ error: 'Event title and YYYY-MM-DD date are required' });
      }
      // Auto-sync straight into Shared Couple Calendar!
      const { rows: evRows } = await db.query(
        `INSERT INTO couple_events (title, event_date, category, content, is_pinned, created_by)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [title, event_date, category, content, is_pinned, myId]
      );
      meta = {
        calendar_event_id: evRows[0].id,
        title,
        event_date,
        category,
        content,
        is_pinned
      };
      text = `${title} · ${event_date}`;
      pushBody = `📅 Event: ${title} (${event_date})`;
    } else if (kind === 'call') {
      const callType = payload.call_type === 'video' ? 'video' : 'audio';
      const roomCode = `Ours-${crypto.randomBytes(6).toString('hex')}`;
      const roomUrl = callType === 'audio'
        ? `https://meet.jit.si/${roomCode}#config.startWithVideoMuted=true`
        : `https://meet.jit.si/${roomCode}`;
      meta = {
        call_type: callType,
        room_code: roomCode,
        room_url: roomUrl,
        started_by: req.user.display_name || req.user.username
      };
      text = callType === 'video' ? 'Video Call' : 'Voice Call';
      pushBody = callType === 'video'
        ? `📹 Incoming Video Call from ${meta.started_by}`
        : `📞 Incoming Voice Call from ${meta.started_by}`;
    } else if (kind === 'sticker') {
      const stickerId = payload.sticker_id ? parseInt(payload.sticker_id, 10) : null;
      let filePath = String(payload.file_path || '').trim();
      let label = String(payload.label || '').trim().slice(0, 40);
      if (stickerId && Number.isInteger(stickerId)) {
        const { rows: stRows } = await db.query('SELECT id, file_path, label FROM chat_stickers WHERE id = $1', [stickerId]);
        if (stRows.length) {
          filePath = stRows[0].file_path;
          if (!label) label = stRows[0].label || '';
        }
      }
      if (!filePath || filePath.includes('..') || /^javascript:/i.test(filePath)) {
        return res.status(400).json({ error: 'Valid sticker file_path or sticker_id is required' });
      }
      meta = { sticker_id: stickerId || null, file_path: filePath, label };
      text = label ? `[Sticker: ${label}]` : '[Sticker]';
      pushBody = label ? `✨ Sticker: ${label}` : '✨ Sent a sticker';
    } else {
      return res.status(400).json({ error: 'Unsupported rich message kind' });
    }

    const { rows } = await db.query(
      `INSERT INTO messages (sender_id, receiver_id, text, msg_kind, meta_json)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING *`,
      [myId, otherId, text, kind, JSON.stringify(meta)]
    );

    const avatarUrl = req.user.avatar ? (req.user.avatar.startsWith('http') ? req.user.avatar : `/uploads/${req.user.avatar}`) : '/icon-192.png';
    sendPushToUser(otherId, {
      title: kind === 'call' ? `${meta.started_by} Calling…` : `${req.user.display_name || req.user.username}`,
      body: pushBody,
      icon: avatarUrl,
      url: `/chat/${myId}`,
      category: 'chat',
      tag: kind === 'call' ? `call-${Date.now()}` : undefined
    }).catch(() => {});

    res.status(201).json({
      message: {
        ...rows[0],
        msg_kind: kind,
        meta_json: meta,
        reactions: {}
      }
    });
  } catch (err) {
    next(err);
  }
});

// Live vote on a chat poll
router.post('/messages/:messageId/vote', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const messageId = parseInt(req.params.messageId, 10);
    const optionIndex = parseInt(req.body?.optionIndex, 10);
    const { rows } = await db.query(
      'SELECT id, sender_id, receiver_id, msg_kind, meta_json FROM messages WHERE id = $1',
      [messageId]
    );
    const msg = rows[0];
    if (!msg || msg.msg_kind !== 'poll') return res.status(404).json({ error: 'Poll not found' });
    if (msg.sender_id !== req.user.id && msg.receiver_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const meta = parseJsonSafe(msg.meta_json, {});
    const options = Array.isArray(meta.options) ? meta.options : [];
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= options.length) {
      return res.status(400).json({ error: 'Invalid poll option' });
    }
    const votes = { ...(meta.votes || {}) };
    const key = String(optionIndex);
    const myId = req.user.id;
    // Remove user's previous vote (single-choice poll)
    for (const k of Object.keys(votes)) {
      votes[k] = (Array.isArray(votes[k]) ? votes[k] : []).filter((uid) => Number(uid) !== Number(myId));
    }
    votes[key] = [...(votes[key] || []), myId];
    const nextMeta = { ...meta, votes };
    await db.query('UPDATE messages SET meta_json = $1::jsonb WHERE id = $2', [JSON.stringify(nextMeta), messageId]);
    res.json({ id: messageId, meta_json: nextMeta });
  } catch (err) {
    next(err);
  }
});

// 1-Tap Save any chat message / important discussion point into Shared Couple Calendar
router.post('/messages/:messageId/save-to-calendar', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const messageId = parseInt(req.params.messageId, 10);
    const { rows } = await db.query('SELECT * FROM messages WHERE id = $1', [messageId]);
    const msg = rows[0];
    if (!msg || msg.is_deleted) return res.status(404).json({ error: 'Message not found' });
    if (msg.sender_id !== req.user.id && msg.receiver_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const title = String(req.body?.title || msg.text || 'Catatan dari Chat').trim().slice(0, 140);
    const event_date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.event_date || ''))
      ? String(req.body.event_date)
      : new Date(msg.created_at || Date.now()).toISOString().slice(0, 10);
    const category = VALID_COUPLE_CATS.has(req.body?.category) ? req.body.category : 'reflection';
    const content = String(req.body?.content !== undefined ? req.body.content : (msg.text || '')).trim().slice(0, 1000);
    const is_pinned = Boolean(req.body?.is_pinned || category === 'reminder');

    const attachments = msg.media_type === 'image' && msg.file_path
      ? [{ url: msg.file_path, name: 'Chat Screenshot', mime: 'image/jpeg' }]
      : [];

    const { rows: evRows } = await db.query(
      `INSERT INTO couple_events (title, event_date, category, content, is_pinned, attachments, created_by)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7) RETURNING *`,
      [title, event_date, category, content, is_pinned, JSON.stringify(attachments), req.user.id]
    );
    res.status(201).json({ event: evRows[0] });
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
    const avatarUrl = req.user.avatar ? (req.user.avatar.startsWith('http') ? req.user.avatar : `/uploads/${req.user.avatar}`) : '/icon-192.png';
    sendPushToUser(otherId, {
      title: `${req.user.display_name || req.user.username}`,
      body: text || (media_type ? `Sent a ${media_type}` : 'Sent an attachment'),
      icon: avatarUrl,
      url: `/chat/${myId}`,
      category: 'chat'
    }).catch(err => console.error('Chat push notification error:', err));

    res.status(201).json({
      message: {
        ...inserted,
        ...replyMeta,
        msg_kind: inserted.msg_kind || 'text',
        meta_json: {},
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
      "UPDATE messages SET is_deleted = TRUE, is_pinned = FALSE, text = '', file_path = NULL, media_type = NULL, reactions = '{}', msg_kind = 'text', meta_json = '{}'::jsonb WHERE id = $1",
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
