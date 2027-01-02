/**
 * Public Read-Only Committee / Family / WO Share Endpoint
 * Mounted at /api/public/wo — strictly allowlisted!
 * ONLY exposes Event Title/Dates/Venue, Rundown, Vendor Name/Category/Contact (ZERO prices/payments/notes),
 * and Confirmed Guests + Seating Tables (ZERO angpao/gifts/private notes).
 */
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { getDb } = require('../db/connection');
const { publicRsvpLimiter } = require('../middleware/rateLimit');

router.use(publicRsvpLimiter);
router.use((req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  next();
});

function isValidToken(t) {
  return typeof t === 'string' && /^[A-Za-z0-9_-]{12,64}$/.test(t);
}

function safeTokenEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// GET /api/public/wo/:token
router.get('/:token', async (req, res) => {
  const token = String(req.params.token || '').trim();
  if (!isValidToken(token)) {
    return res.status(404).json({ error: 'Committee schedule link not found' });
  }

  try {
    const db = getDb();
    const { rows: settingsRows } = await db.query(
      `SELECT title, wedding_date, engagement_date, rsvp_venue, rsvp_event_time, wo_share_enabled, wo_share_token
       FROM wedding_settings
       ORDER BY id ASC
       LIMIT 1`
    );
    const settings = settingsRows[0];

    if (!settings || !settings.wo_share_enabled || !safeTokenEqual(settings.wo_share_token, token)) {
      return res.status(404).json({ error: 'This committee share link is disabled or invalid' });
    }

    const [rundownRes, vendorsRes, tablesRes, guestsRes] = await Promise.all([
      db.query(
        `SELECT id, event_phase, start_time, end_time, title, pic, location, notes
         FROM wedding_rundown
         ORDER BY event_phase ASC, start_time ASC, id ASC`
      ),
      db.query(
        `SELECT id, name, category, event_phase, status, contact_info
         FROM wedding_vendors
         WHERE status != 'cancelled'
         ORDER BY CASE
           WHEN status = 'paid_off' THEN 0
           WHEN status = 'dp_paid' THEN 1
           WHEN status = 'booked' THEN 2
           ELSE 3
         END, category ASC, name ASC`
      ),
      db.query(
        `SELECT id, name, zone, capacity
         FROM wedding_tables
         ORDER BY sort_order ASC, id ASC`
      ),
      db.query(
        `SELECT id, name, side, pax, invitation_status, table_name
         FROM wedding_guests
         WHERE invitation_status IN ('confirmed', 'invited')
         ORDER BY CASE WHEN invitation_status = 'confirmed' THEN 0 ELSE 1 END,
                  COALESCE(NULLIF(table_name, ''), 'ZZZ') ASC,
                  name ASC`
      )
    ]);

    const confirmedPax = guestsRes.rows
      .filter((g) => g.invitation_status === 'confirmed')
      .reduce((sum, g) => sum + Number(g.pax || 1), 0);

    res.json({
      event: {
        title: settings.title || 'Our Wedding',
        wedding_date: settings.wedding_date || null,
        engagement_date: settings.engagement_date || null,
        venue: settings.rsvp_venue || '',
        event_time: settings.rsvp_event_time || ''
      },
      summary: {
        rundownCount: rundownRes.rows.length,
        vendorCount: vendorsRes.rows.length,
        tableCount: tablesRes.rows.length,
        confirmedGuestCount: guestsRes.rows.filter((g) => g.invitation_status === 'confirmed').length,
        confirmedPax
      },
      rundown: rundownRes.rows,
      vendors: vendorsRes.rows,
      tables: tablesRes.rows,
      guests: guestsRes.rows
    });
  } catch (err) {
    console.error('[PublicWO] GET error:', err);
    res.status(500).json({ error: 'Could not load committee view' });
  }
});

module.exports = router;
