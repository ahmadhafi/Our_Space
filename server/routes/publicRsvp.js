/**
 * Public Unauthenticated Guest RSVP Endpoints
 * Mounted at /api/public/rsvp — supports both general event link and personalized per-guest links.
 * Strictly leaks zero private finance or couple data.
 */
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { getDb } = require('../db/connection');
const { publicRsvpLimiter } = require('../middleware/rateLimit');
const { sendPushToUser } = require('../services/pushService');

router.use(publicRsvpLimiter);
router.use((req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  next();
});

const VALID_SIDES = ['groom', 'bride', 'mutual', 'family', 'work'];

function isValidToken(t) {
  return typeof t === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(t);
}

function safeTokenEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// GET /api/public/rsvp/:token
router.get('/:token', async (req, res) => {
  const token = String(req.params.token || '').trim();
  if (!isValidToken(token)) {
    return res.status(404).json({ error: 'Invitation link not found' });
  }

  try {
    const db = getDb();

    // 1. Check general event link first
    const { rows: settingsRows } = await db.query(
      `SELECT title, wedding_date, engagement_date, rsvp_enabled, rsvp_token, rsvp_message, rsvp_venue, rsvp_event_time
       FROM wedding_settings
       ORDER BY id ASC
       LIMIT 1`
    );
    const settings = settingsRows[0];

    if (settings && settings.rsvp_enabled && safeTokenEqual(settings.rsvp_token, token)) {
      return res.json({
        mode: 'general',
        event: {
          title: settings.title || 'Our Wedding',
          wedding_date: settings.wedding_date || null,
          engagement_date: settings.engagement_date || null,
          venue: settings.rsvp_venue || '',
          event_time: settings.rsvp_event_time || '',
          message: settings.rsvp_message || ''
        }
      });
    }

    // 2. Check personalized per-guest token (even if general link is toggled off, explicit invite tokens work when settings exist)
    const { rows: guestRows } = await db.query(
      `SELECT id, name, side, pax, invitation_status, rsvp_note
       FROM wedding_guests
       WHERE rsvp_token = $1
       LIMIT 1`,
      [token]
    );
    if (guestRows.length > 0 && settings) {
      const g = guestRows[0];
      return res.json({
        mode: 'guest',
        event: {
          title: settings.title || 'Our Wedding',
          wedding_date: settings.wedding_date || null,
          engagement_date: settings.engagement_date || null,
          venue: settings.rsvp_venue || '',
          event_time: settings.rsvp_event_time || '',
          message: settings.rsvp_message || ''
        },
        guest: {
          name: g.name,
          side: g.side,
          pax: Number(g.pax || 1),
          invitation_status: g.invitation_status,
          rsvp_note: g.rsvp_note || ''
        }
      });
    }

    return res.status(404).json({ error: 'Invitation link is invalid or currently closed' });
  } catch (err) {
    console.error('[PublicRSVP] GET error:', err);
    res.status(500).json({ error: 'Could not load invitation' });
  }
});

// POST /api/public/rsvp/:token
router.post(
  '/:token',
  [
    body('status').isIn(['confirmed', 'declined']).withMessage('Please select attending or unable to attend'),
    body('pax').optional().isInt({ min: 1, max: 10 }).withMessage('Pax must be between 1 and 10'),
    body('note').optional().trim().isLength({ max: 300 }),
    body('name').optional().trim().isLength({ min: 1, max: 120 }),
    body('side').optional().isIn(VALID_SIDES)
  ],
  async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!isValidToken(token)) {
      return res.status(404).json({ error: 'Invitation link not found' });
    }
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { status, note = '' } = req.body;
      const pax = status === 'declined' ? 1 : Math.min(10, Math.max(1, parseInt(req.body.pax || '1', 10) || 1));

      const { rows: settingsRows } = await db.query(
        'SELECT title, rsvp_enabled, rsvp_token FROM wedding_settings ORDER BY id ASC LIMIT 1'
      );
      const settings = settingsRows[0];

      let guestResult = null;
      let mode = 'guest';

      // Case A: General event RSVP link
      if (settings && settings.rsvp_enabled && safeTokenEqual(settings.rsvp_token, token)) {
        mode = 'general';
        const name = String(req.body.name || '').trim();
        if (!name) {
          return res.status(400).json({ error: 'Please enter your full name' });
        }
        const side = VALID_SIDES.includes(req.body.side) ? req.body.side : 'mutual';

        const { rows: existing } = await db.query(
          'SELECT id FROM wedding_guests WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) LIMIT 1',
          [name]
        );
        if (existing.length > 0) {
          const { rows } = await db.query(
            `UPDATE wedding_guests
             SET invitation_status = $1, pax = $2, rsvp_note = $3, side = $4
             WHERE id = $5
             RETURNING name, side, pax, invitation_status, rsvp_note`,
            [status, pax, note, side, existing[0].id]
          );
          guestResult = rows[0];
        } else {
          const { rows } = await db.query(
            `INSERT INTO wedding_guests (name, side, pax, invitation_status, rsvp_note)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING name, side, pax, invitation_status, rsvp_note`,
            [name, side, pax, status, note]
          );
          guestResult = rows[0];
        }
      } else {
        // Case B: Personalized guest RSVP token
        const { rows: guestRows } = await db.query(
          'SELECT id, name FROM wedding_guests WHERE rsvp_token = $1 LIMIT 1',
          [token]
        );
        if (!guestRows.length) {
          return res.status(404).json({ error: 'Invitation link is invalid or currently closed' });
        }
        const { rows } = await db.query(
          `UPDATE wedding_guests
           SET invitation_status = $1, pax = $2, rsvp_note = $3
           WHERE id = $4
           RETURNING name, side, pax, invitation_status, rsvp_note`,
          [status, pax, note, guestRows[0].id]
        );
        guestResult = rows[0];
      }

      // Notify both couple users asynchronously
      try {
        const { rows: users } = await db.query('SELECT id FROM users');
        const label = status === 'confirmed' ? `attending (${pax} pax)` : 'unable to attend';
        for (const u of users) {
          sendPushToUser(u.id, {
            title: status === 'confirmed' ? 'New RSVP Confirmed! 🎉' : 'RSVP Update 💌',
            body: `${guestResult.name} responded: ${label}${note ? ` — "${note.slice(0, 80)}"` : ''}`,
            url: '/wedding',
            category: 'wedding',
            tag: `rsvp-${Date.now()}`
          }).catch(() => {});
        }
      } catch {
        // non-fatal
      }

      res.json({
        message: status === 'confirmed' ? 'Thank you! Your attendance is confirmed.' : 'Thank you for letting us know.',
        mode,
        guest: guestResult
      });
    } catch (err) {
      console.error('[PublicRSVP] POST error:', err);
      res.status(500).json({ error: 'Could not submit RSVP' });
    }
  }
);

module.exports = router;
