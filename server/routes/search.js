/**
 * Global Cross-Module Search Endpoint
 * Mounted at /api/search — 100% authenticated.
 * Searches across Chat, Wedding Notes/Meetings, Documents, Vendors, Tasks, Calendar Events, and Finance.
 */
const express = require('express');
const router = express.Router();
const { getDb } = require('../db/connection');
const { authenticateToken } = require('../middleware/auth');

router.use(authenticateToken);

// GET /api/search?q=<keyword>
router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) {
    return res.json({
      query: q,
      total: 0,
      results: {
        chat: [],
        notes: [],
        documents: [],
        vendors: [],
        tasks: [],
        calendar: [],
        finance: []
      }
    });
  }

  try {
    const db = getDb();
    const myId = req.user.id;
    const like = `%${q}%`;

    const [
      chatRes,
      notesRes,
      docsRes,
      vendorsRes,
      tasksRes,
      calendarRes,
      wedTxRes,
      finRes
    ] = await Promise.all([
      db.query(
        `SELECT m.id, m.sender_id, m.receiver_id, m.text, m.msg_kind, m.created_at,
                CASE WHEN m.sender_id = $1 THEN m.receiver_id ELSE m.sender_id END AS partner_id,
                COALESCE(u.display_name, u.username) AS sender_name
         FROM messages m
         JOIN users u ON m.sender_id = u.id
         WHERE (m.sender_id = $1 OR m.receiver_id = $1)
           AND m.is_deleted = FALSE
           AND m.text ILIKE $2
         ORDER BY m.created_at DESC
         LIMIT 6`,
        [myId, like]
      ),
      db.query(
        `SELECT id, topic, note_type, event_phase, category, meeting_date, decisions, content
         FROM wedding_notes
         WHERE topic ILIKE $1 OR content ILIKE $1 OR decisions ILIKE $1 OR location ILIKE $1 OR attendees ILIKE $1
         ORDER BY is_pinned DESC, updated_at DESC
         LIMIT 6`,
        [like]
      ),
      db.query(
        `SELECT id, title, category, event_phase, status, owner, file_name, due_date, notes
         FROM wedding_documents
         WHERE title ILIKE $1 OR notes ILIKE $1 OR COALESCE(file_name, '') ILIKE $1
         ORDER BY updated_at DESC
         LIMIT 6`,
        [like]
      ),
      db.query(
        `SELECT id, name, category, event_phase, status, total_price, paid_amount, contact_info, due_date
         FROM wedding_vendors
         WHERE name ILIKE $1 OR category ILIKE $1 OR contact_info ILIKE $1 OR notes ILIKE $1
         ORDER BY id DESC
         LIMIT 6`,
        [like]
      ),
      db.query(
        `SELECT id, title, stage, category, assigned_to, due_date, is_completed
         FROM wedding_tasks
         WHERE title ILIKE $1 OR category ILIKE $1 OR notes ILIKE $1
         ORDER BY is_completed ASC, due_date ASC NULLS LAST
         LIMIT 6`,
        [like]
      ),
      db.query(
        `SELECT id, title, event_date, category, content, is_pinned
         FROM couple_events
         WHERE title ILIKE $1 OR content ILIKE $1
         ORDER BY event_date DESC
         LIMIT 6`,
        [like]
      ),
      db.query(
        `SELECT id, 'wedding' AS ledger, type, event_phase, category, amount, note, date
         FROM wedding_transactions
         WHERE category ILIKE $1 OR note ILIKE $1
         ORDER BY date DESC, id DESC
         LIMIT 4`,
        [like]
      ),
      db.query(
        `SELECT id, 'daily' AS ledger, type, split_type, category, amount, note, date
         FROM finance_entries
         WHERE (split_type = 'shared' OR user_id = $2)
           AND (category ILIKE $1 OR note ILIKE $1)
         ORDER BY date DESC, id DESC
         LIMIT 4`,
        [like, myId]
      )
    ]);

    const finance = [...wedTxRes.rows, ...finRes.rows]
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .slice(0, 6);

    const results = {
      chat: chatRes.rows,
      notes: notesRes.rows,
      documents: docsRes.rows,
      vendors: vendorsRes.rows,
      tasks: tasksRes.rows,
      calendar: calendarRes.rows,
      finance
    };

    const total = Object.values(results).reduce((sum, arr) => sum + arr.length, 0);
    res.json({ query: q, total, results });
  } catch (err) {
    console.error('[Search] Global search error:', err);
    res.status(500).json({ error: 'Search failed' });
  }
});

module.exports = router;
