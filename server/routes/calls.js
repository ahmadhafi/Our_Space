/**
 * Native In-App WebRTC Voice & Video Call Signaling (HTTP-Polling)
 * Works 100% natively on cPanel without WebSockets, login, or duration limits!
 * Media flows peer-to-peer directly between phones via free Google STUN (+ optional TURN env vars).
 */
const express = require('express');
const router = express.Router();
const { getDb } = require('../db/connection');
const { authenticateToken } = require('../middleware/auth');
const { sendPushToUser } = require('../services/pushService');

router.use(authenticateToken);

function getIceServers() {
  const servers = [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun2.l.google.com:19302',
        'stun:stun.cloudflare.com:3478'
      ]
    }
  ];
  let turnConfigured = false;
  if (process.env.TURN_URL) {
    const turnEntry = { urls: process.env.TURN_URL.split(',').map((s) => s.trim()).filter(Boolean) };
    if (process.env.TURN_USER) turnEntry.username = process.env.TURN_USER;
    if (process.env.TURN_PASS) turnEntry.credential = process.env.TURN_PASS;
    if (turnEntry.urls.length) {
      servers.push(turnEntry);
      turnConfigured = true;
    }
  }
  return { servers, turnConfigured };
}

// GET /api/calls/ice-config
router.get('/ice-config', (req, res) => {
  const { servers, turnConfigured } = getIceServers();
  res.json({ iceServers: servers, turnConfigured });
});

// Helper: expire stale ringing calls older than 65 seconds
async function expireStaleCalls(db) {
  try {
    const { rows: stale } = await db.query(
      `UPDATE call_sessions
       SET status = 'missed', ended_at = NOW(), updated_at = NOW()
       WHERE status = 'ringing' AND created_at < NOW() - INTERVAL '65 seconds'
       RETURNING id, message_id`
    );
    for (const s of stale) {
      if (s.message_id) {
        await db.query(
          `UPDATE messages
           SET meta_json = jsonb_set(COALESCE(meta_json, '{}'::jsonb), '{call_status}', '"missed"'::jsonb)
           WHERE id = $1`,
          [s.message_id]
        ).catch(() => {});
      }
    }
  } catch {
    // non-fatal
  }
}

// GET /api/calls/incoming — poll for active incoming call for current user
router.get('/incoming', async (req, res) => {
  try {
    const db = getDb();
    await expireStaleCalls(db);
    const { rows } = await db.query(
      `SELECT c.id, c.caller_id, c.callee_id, c.call_type, c.status, c.offer_sdp, c.created_at,
              u.username AS caller_username, u.display_name AS caller_name, u.avatar AS caller_avatar
       FROM call_sessions c
       JOIN users u ON c.caller_id = u.id
       WHERE c.callee_id = $1 AND c.status = 'ringing'
       ORDER BY c.created_at DESC
       LIMIT 1`,
      [req.user.id]
    );
    res.json({ incoming: rows[0] || null });
  } catch (err) {
    console.error('[Calls] incoming error:', err);
    res.status(500).json({ error: 'Could not check incoming calls' });
  }
});

// GET /api/calls/:id — fetch live signaling state (SDP + ICE candidates)
router.get('/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid call id' });
  try {
    const db = getDb();
    await expireStaleCalls(db);
    const { rows } = await db.query(
      `SELECT c.*,
              u1.username AS caller_username, u1.display_name AS caller_name, u1.avatar AS caller_avatar,
              u2.username AS callee_username, u2.display_name AS callee_name, u2.avatar AS callee_avatar
       FROM call_sessions c
       JOIN users u1 ON c.caller_id = u1.id
       JOIN users u2 ON c.callee_id = u2.id
       WHERE c.id = $1`,
      [id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Call not found' });
    const call = rows[0];
    if (call.caller_id !== req.user.id && call.callee_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    res.json({ call });
  } catch (err) {
    console.error('[Calls] get error:', err);
    res.status(500).json({ error: 'Could not fetch call state' });
  }
});

// POST /api/calls/start — initiate a direct in-app WebRTC call
router.post('/start', async (req, res) => {
  try {
    const db = getDb();
    const callerId = req.user.id;
    const calleeId = parseInt(req.body?.callee_id, 10);
    const callType = req.body?.call_type === 'video' ? 'video' : 'audio';
    const offerSdp = req.body?.offer_sdp ? String(req.body.offer_sdp) : null;

    if (!Number.isInteger(calleeId) || calleeId <= 0 || calleeId === callerId) {
      return res.status(400).json({ error: 'Valid partner callee_id is required' });
    }
    if (!offerSdp) {
      return res.status(400).json({ error: 'WebRTC offer_sdp is required' });
    }

    // End any older ringing call from this caller cleanly
    await db.query(
      `UPDATE call_sessions SET status = 'ended', ended_at = NOW(), updated_at = NOW()
       WHERE caller_id = $1 AND status IN ('ringing', 'accepted')`,
      [callerId]
    );

    // Fetch real caller display_name & avatar (auth middleware only sets id, username, is_admin)
    const { rows: callerRows } = await db.query(
      'SELECT username, display_name, avatar FROM users WHERE id = $1',
      [callerId]
    );
    const callerProfile = callerRows[0] || {};
    const callerName = callerProfile.display_name || callerProfile.username || req.user.username;

    // Log call bubble in chat history
    const meta = {
      call_type: callType,
      started_by: callerName,
      in_app: true,
      call_status: 'ringing',
      duration_sec: 0
    };
    const { rows: msgRows } = await db.query(
      `INSERT INTO messages (sender_id, receiver_id, text, msg_kind, meta_json)
       VALUES ($1, $2, $3, 'call', $4::jsonb)
       RETURNING *`,
      [callerId, calleeId, callType === 'video' ? 'Video Call' : 'Voice Call', JSON.stringify(meta)]
    );
    const msgRow = msgRows[0];

    const { rows: callRows } = await db.query(
      `INSERT INTO call_sessions (caller_id, callee_id, call_type, status, offer_sdp, message_id)
       VALUES ($1, $2, $3, 'ringing', $4, $5)
       RETURNING *`,
      [callerId, calleeId, callType, offerSdp, msgRow.id]
    );
    const call = callRows[0];

    // Attach call_session_id back onto the message meta
    const updatedMeta = { ...meta, call_session_id: call.id };
    await db.query('UPDATE messages SET meta_json = $1::jsonb WHERE id = $2', [JSON.stringify(updatedMeta), msgRow.id]);

    // Ring callee via high-urgency push notification (bound wait so slow push never delays call start)
    const avatarUrl = callerProfile.avatar
      ? (callerProfile.avatar.startsWith('http') ? callerProfile.avatar : `/uploads/${callerProfile.avatar}`)
      : '/icon-192.png';
    const pushPromise = sendPushToUser(calleeId, {
      title: callType === 'video' ? `📹 Video Call · ${callerName}` : `📞 ${callerName} Menelepon`,
      body: callType === 'video' ? 'Ketuk untuk mengangkat panggilan video!' : 'Ketuk untuk mengangkat panggilan suara!',
      icon: avatarUrl,
      url: `/chat/${callerId}`,
      category: 'chat',
      tag: `incoming-call-${call.id}`,
      isCall: true,
      callId: call.id,
      callType
    }).catch(() => ({ sentCount: 0, failCount: 1, totalSubscriptions: 0 }));

    const pushInfo = await Promise.race([
      pushPromise,
      new Promise((resolve) => setTimeout(() => resolve({ pending: true }), 1800))
    ]);

    res.status(201).json({
      call,
      push_info: pushInfo,
      message: { ...msgRow, msg_kind: 'call', meta_json: updatedMeta, reactions: {} }
    });
  } catch (err) {
    console.error('[Calls] start error:', err);
    res.status(500).json({ error: 'Could not start call' });
  }
});

// POST /api/calls/:id/answer — callee answers with SDP answer
router.post('/:id/answer', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const answerSdp = req.body?.answer_sdp ? String(req.body.answer_sdp) : null;
  if (!Number.isInteger(id) || id <= 0 || !answerSdp) {
    return res.status(400).json({ error: 'Valid call id and answer_sdp required' });
  }
  try {
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT * FROM call_sessions WHERE id = $1', [id]);
    if (!curRows.length) return res.status(404).json({ error: 'Call not found' });
    const cur = curRows[0];
    if (cur.callee_id !== req.user.id) return res.status(403).json({ error: 'Only callee can answer' });
    if (cur.status !== 'ringing') return res.status(409).json({ error: `Call is already ${cur.status}` });

    const { rows } = await db.query(
      `UPDATE call_sessions
       SET status = 'accepted', answer_sdp = $1, answered_at = NOW(), updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [answerSdp, id]
    );
    if (cur.message_id) {
      await db.query(
        `UPDATE messages
         SET meta_json = jsonb_set(COALESCE(meta_json, '{}'::jsonb), '{call_status}', '"accepted"'::jsonb)
         WHERE id = $1`,
        [cur.message_id]
      ).catch(() => {});
    }
    res.json({ call: rows[0] });
  } catch (err) {
    console.error('[Calls] answer error:', err);
    res.status(500).json({ error: 'Could not answer call' });
  }
});

// POST /api/calls/:id/candidate — append ICE candidate
router.post('/:id/candidate', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const candidate = req.body?.candidate;
  if (!Number.isInteger(id) || id <= 0 || !candidate) {
    return res.status(400).json({ error: 'Valid call id and candidate required' });
  }
  try {
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT id, caller_id, callee_id FROM call_sessions WHERE id = $1', [id]);
    if (!curRows.length) return res.status(404).json({ error: 'Call not found' });
    const cur = curRows[0];
    if (cur.caller_id !== req.user.id && cur.callee_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const col = cur.caller_id === req.user.id ? 'caller_candidates' : 'callee_candidates';
    await db.query(
      `UPDATE call_sessions
       SET ${col} = COALESCE(${col}, '[]'::jsonb) || $1::jsonb, updated_at = NOW()
       WHERE id = $2`,
      [JSON.stringify([candidate]), id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('[Calls] candidate error:', err);
    res.status(500).json({ error: 'Could not save candidate' });
  }
});

// POST /api/calls/:id/status — decline, end, or miss call (+ save duration to chat bubble)
router.post('/:id/status', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const nextStatus = String(req.body?.status || '').trim();
  if (!Number.isInteger(id) || id <= 0 || !['declined', 'ended', 'missed'].includes(nextStatus)) {
    return res.status(400).json({ error: 'Valid call id and status (declined|ended|missed) required' });
  }
  try {
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT * FROM call_sessions WHERE id = $1', [id]);
    if (!curRows.length) return res.status(404).json({ error: 'Call not found' });
    const cur = curRows[0];
    if (cur.caller_id !== req.user.id && cur.callee_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const durationSec = cur.answered_at
      ? Math.max(0, Math.round((Date.now() - new Date(cur.answered_at).getTime()) / 1000))
      : 0;

    const { rows } = await db.query(
      `UPDATE call_sessions
       SET status = $1, ended_at = NOW(), updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [nextStatus, id]
    );

    if (cur.message_id) {
      const { rows: mRows } = await db.query('SELECT meta_json FROM messages WHERE id = $1', [cur.message_id]);
      if (mRows.length) {
        const meta = typeof mRows[0].meta_json === 'string' ? JSON.parse(mRows[0].meta_json || '{}') : (mRows[0].meta_json || {});
        const nextMeta = { ...meta, call_status: nextStatus, duration_sec: durationSec };
        await db.query('UPDATE messages SET meta_json = $1::jsonb WHERE id = $2', [JSON.stringify(nextMeta), cur.message_id]).catch(() => {});
      }
    }

    res.json({ call: rows[0], duration_sec: durationSec });
  } catch (err) {
    console.error('[Calls] status error:', err);
    res.status(500).json({ error: 'Could not update call status' });
  }
});

module.exports = router;
