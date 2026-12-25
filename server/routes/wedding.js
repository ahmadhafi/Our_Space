/**
 * Wedding Hub Routes — "Road to Marriage" planning module
 * Integrates with existing finance_goals, users.split_ratio_percent,
 * activity_logs, and push notifications.
 */

const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const { getDb } = require('../db/connection');
const { authenticateToken } = require('../middleware/auth');
const { sendPushToPartner } = require('../services/pushService');

const VALID_STAGES = ['12-6m', '6-3m', '3-1m', 'final-month'];
const VALID_VENDOR_STATUSES = ['shortlist', 'booked', 'dp_paid', 'paid_off', 'cancelled'];
const VALID_SIDES = ['groom', 'bride', 'mutual', 'family', 'work'];
const VALID_INVITE_STATUSES = ['planned', 'invited', 'confirmed', 'declined'];

const DEFAULT_WEDDING_TASKS = [
  { title: 'Sepakati tanggal & konsep acara (Akad / Resepsi)', stage: '12-6m', category: 'Family', assigned_to: 'together' },
  { title: 'Tentukan total budget & buat Wedding Fund goal', stage: '12-6m', category: 'Other', assigned_to: 'together' },
  { title: 'Survey & booking Venue / Gedung', stage: '12-6m', category: 'Vendor', assigned_to: 'together' },
  { title: 'Tentukan & booking Catering', stage: '12-6m', category: 'Vendor', assigned_to: 'together' },
  { title: 'Booking Fotografer & Videografer', stage: '6-3m', category: 'Vendor', assigned_to: 'together' },
  { title: 'Booking MUA & Dekorasi', stage: '6-3m', category: 'Vendor', assigned_to: 'together' },
  { title: 'Siapkan Cincin Nikah & Mahar', stage: '6-3m', category: 'Seserahan', assigned_to: 'together' },
  { title: 'Susun daftar tamu final & estimasi pax', stage: '6-3m', category: 'Invitation', assigned_to: 'together' },
  { title: 'Fitting busana pengantin & keluarga', stage: '3-1m', category: 'Attire', assigned_to: 'together' },
  { title: 'Urus berkas KUA / surat pengantar (N1–N4)', stage: '3-1m', category: 'Admin/KUA', assigned_to: 'together' },
  { title: 'Cetak / siapkan undangan digital & souvenir', stage: '3-1m', category: 'Invitation', assigned_to: 'together' },
  { title: 'Finalisasi isi Seserahan & Hantaran', stage: '3-1m', category: 'Seserahan', assigned_to: 'together' },
  { title: 'Sebar undangan & konfirmasi RSVP', stage: 'final-month', category: 'Invitation', assigned_to: 'together' },
  { title: 'Technical Meeting (TM) dengan seluruh vendor', stage: 'final-month', category: 'Vendor', assigned_to: 'together' },
  { title: 'Pelunasan seluruh vendor & siapkan amplop darurat', stage: 'final-month', category: 'Vendor', assigned_to: 'together' }
];

router.use(authenticateToken);

async function ensureSettingsRow(db) {
  const { rows } = await db.query('SELECT * FROM wedding_settings ORDER BY id ASC LIMIT 1');
  if (rows.length > 0) return rows[0];
  const inserted = await db.query(
    "INSERT INTO wedding_settings (title) VALUES ('Our Wedding') RETURNING *"
  );
  return inserted.rows[0];
}

// GET /api/wedding/overview
router.get('/overview', async (req, res) => {
  try {
    const db = getDb();
    const settings = await ensureSettingsRow(db);

    // Fetch users for split ratio calculation
    const { rows: users } = await db.query(
      'SELECT id, username, display_name, avatar, split_ratio_percent FROM users ORDER BY id ASC'
    );

    // Fetch all finance goals so user can link one
    const { rows: goals } = await db.query(
      'SELECT id, title, target_amount, current_amount, deadline, type FROM finance_goals ORDER BY created_at DESC'
    );

    const linkedGoal = settings.linked_goal_id
      ? goals.find(g => g.id === settings.linked_goal_id) || null
      : null;

    // Fetch tasks, vendors, guests, and wedding-allocated investments
    const { rows: tasks } = await db.query('SELECT * FROM wedding_tasks ORDER BY due_date ASC NULLS LAST, id ASC');
    const { rows: vendors } = await db.query('SELECT * FROM wedding_vendors ORDER BY due_date ASC NULLS LAST, id ASC');
    const { rows: guests } = await db.query('SELECT * FROM wedding_guests');
    const { rows: invSumRows } = await db.query(
      'SELECT COALESCE(SUM(current_value), 0) AS total FROM investments WHERE include_in_wedding = TRUE'
    );
    const investmentSaved = Number(invSumRows[0]?.total || 0);

    // Countdown math
    let daysRemaining = null;
    let monthsRemaining = null;
    if (settings.wedding_date) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const target = new Date(`${settings.wedding_date}T00:00:00`);
      const diffMs = target.getTime() - today.getTime();
      daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
      monthsRemaining = Math.max(0, daysRemaining / 30.44);
    }

    // Savings pace calculation (Linked Finance Goal + Wedding-allocated Investments)
    const effectiveTarget = Number(settings.target_budget) > 0
      ? Number(settings.target_budget)
      : Number(linkedGoal?.target_amount || 0);
    const goalSaved = Number(linkedGoal?.current_amount || 0);
    const savedAmount = goalSaved + investmentSaved;
    const savingsRemaining = Math.max(0, effectiveTarget - savedAmount);
    const savingsProgressPct = effectiveTarget > 0
      ? Math.min(100, Math.round((savedAmount / effectiveTarget) * 100))
      : 0;

    let monthlyRequired = 0;
    let perPersonMonthly = [];
    let paceStatus = 'no_date'; // 'completed' | 'on_track' | 'tight' | 'overdue' | 'no_date' | 'no_target'

    if (effectiveTarget === 0) {
      paceStatus = 'no_target';
    } else if (savingsRemaining === 0) {
      paceStatus = 'completed';
    } else if (daysRemaining === null) {
      paceStatus = 'no_date';
    } else if (daysRemaining <= 0) {
      paceStatus = 'overdue';
      monthlyRequired = savingsRemaining;
    } else {
      const monthsForCalc = Math.max(1, Math.ceil(daysRemaining / 30.44));
      monthlyRequired = Math.ceil(savingsRemaining / monthsForCalc);
      paceStatus = monthsForCalc <= 3 && savingsProgressPct < 50 ? 'tight' : 'on_track';
    }

    if (monthlyRequired > 0 && users.length > 0) {
      const totalRatio = users.reduce((s, u) => s + Number(u.split_ratio_percent ?? 50), 0) || (users.length * 50);
      perPersonMonthly = users.map(u => {
        const sharePct = Math.round((Number(u.split_ratio_percent ?? 50) / totalRatio) * 100);
        return {
          id: u.id,
          username: u.username,
          display_name: u.display_name || u.username,
          avatar: u.avatar,
          ratio_percent: sharePct,
          monthly_amount: Math.ceil((monthlyRequired * sharePct) / 100)
        };
      });
    }

    // Tasks summary
    const totalTasks = tasks.length;
    const completedTasks = tasks.filter(t => t.is_completed).length;
    const tasksProgressPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    // Vendors summary (exclude cancelled)
    const activeVendors = vendors.filter(v => v.status !== 'cancelled');
    const bookedVendors = activeVendors.filter(v => ['booked', 'dp_paid', 'paid_off'].includes(v.status));
    const vendorCommitted = bookedVendors.reduce((s, v) => s + Number(v.total_price || 0), 0);
    const vendorPaid = bookedVendors.reduce((s, v) => s + Number(v.paid_amount || 0), 0);
    const vendorRemaining = Math.max(0, vendorCommitted - vendorPaid);

    // Guests summary
    const totalInvitations = guests.length;
    const totalPax = guests
      .filter(g => g.invitation_status !== 'declined')
      .reduce((s, g) => s + Number(g.pax || 1), 0);
    const confirmedPax = guests
      .filter(g => g.invitation_status === 'confirmed')
      .reduce((s, g) => s + Number(g.pax || 1), 0);
    const estimatedCateringCost = totalPax * Number(settings.catering_cost_per_pax || 0);

    // Weighted readiness score (60% savings + 40% checklist, or whichever exists)
    let readinessPct = 0;
    if (effectiveTarget > 0 && totalTasks > 0) {
      readinessPct = Math.round(savingsProgressPct * 0.6 + tasksProgressPct * 0.4);
    } else if (effectiveTarget > 0) {
      readinessPct = savingsProgressPct;
    } else if (totalTasks > 0) {
      readinessPct = tasksProgressPct;
    }

    // Upcoming deadlines (combine incomplete tasks + unpaid booked vendors with due_date)
    const upcomingDeadlines = [
      ...tasks
        .filter(t => !t.is_completed && t.due_date)
        .map(t => ({
          id: `task-${t.id}`,
          type: 'task',
          title: t.title,
          due_date: t.due_date,
          meta: t.category
        })),
      ...bookedVendors
        .filter(v => v.due_date && Number(v.paid_amount) < Number(v.total_price))
        .map(v => ({
          id: `vendor-${v.id}`,
          type: 'vendor',
          title: `${v.name} payment`,
          due_date: v.due_date,
          meta: `Rp ${(Number(v.total_price) - Number(v.paid_amount)).toLocaleString('id-ID')} left`
        }))
    ]
      .sort((a, b) => a.due_date.localeCompare(b.due_date))
      .slice(0, 5);

    res.json({
      settings,
      users,
      availableGoals: goals,
      linkedGoal,
      countdown: {
        daysRemaining,
        monthsRemaining: monthsRemaining !== null ? Number(monthsRemaining.toFixed(1)) : null,
        weddingDate: settings.wedding_date,
        engagementDate: settings.engagement_date
      },
      savings: {
        target: effectiveTarget,
        saved: savedAmount,
        goalSaved,
        investmentSaved,
        remaining: savingsRemaining,
        progressPct: savingsProgressPct,
        monthlyRequired,
        perPersonMonthly,
        paceStatus
      },
      tasksSummary: {
        total: totalTasks,
        completed: completedTasks,
        progressPct: tasksProgressPct
      },
      vendorsSummary: {
        total: activeVendors.length,
        booked: bookedVendors.length,
        committed: vendorCommitted,
        paid: vendorPaid,
        remaining: vendorRemaining
      },
      guestsSummary: {
        totalInvitations,
        totalPax,
        confirmedPax,
        cateringCostPerPax: Number(settings.catering_cost_per_pax || 0),
        estimatedCateringCost
      },
      readinessPct,
      upcomingDeadlines
    });
  } catch (err) {
    console.error('Wedding overview error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/wedding/settings
router.put('/settings',
  [
    body('title').optional().trim().isLength({ min: 1, max: 100 }),
    body('wedding_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('Wedding date must be YYYY-MM-DD'),
    body('engagement_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('Engagement date must be YYYY-MM-DD'),
    body('target_budget').optional().isInt({ min: 0 }).withMessage('Target budget must be non-negative'),
    body('linked_goal_id').optional({ nullable: true }).custom(v => v === null || v === '' || Number.isInteger(Number(v))),
    body('catering_cost_per_pax').optional().isInt({ min: 0 }).withMessage('Catering cost per pax must be non-negative'),
    body('notes').optional().trim().isLength({ max: 1000 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const existing = await ensureSettingsRow(db);

      const title = req.body.title !== undefined ? req.body.title : existing.title;
      const wedding_date = req.body.wedding_date !== undefined ? (req.body.wedding_date || null) : existing.wedding_date;
      const engagement_date = req.body.engagement_date !== undefined ? (req.body.engagement_date || null) : existing.engagement_date;
      const target_budget = req.body.target_budget !== undefined ? Number(req.body.target_budget) : existing.target_budget;
      const linked_goal_id = req.body.linked_goal_id !== undefined
        ? (req.body.linked_goal_id === null || req.body.linked_goal_id === '' ? null : Number(req.body.linked_goal_id))
        : existing.linked_goal_id;
      const catering_cost_per_pax = req.body.catering_cost_per_pax !== undefined
        ? Number(req.body.catering_cost_per_pax)
        : existing.catering_cost_per_pax;
      const notes = req.body.notes !== undefined ? req.body.notes : existing.notes;

      const { rows } = await db.query(
        `UPDATE wedding_settings
         SET title = $1, wedding_date = $2, engagement_date = $3, target_budget = $4,
             linked_goal_id = $5, catering_cost_per_pax = $6, notes = $7, updated_at = NOW()
         WHERE id = $8
         RETURNING *`,
        [title, wedding_date, engagement_date, target_budget, linked_goal_id, catering_cost_per_pax, notes, existing.id]
      );

      await db.query(
        'INSERT INTO activity_logs (user_id, action_type, description, metadata, created_at) VALUES ($1, $2, $3, $4, $5)',
        [req.user.id, 'WEDDING_SETTINGS_UPDATED', `${req.user.username} updated wedding plan settings`, '{}', new Date().toISOString()]
      );

      res.json({ settings: rows[0] });
    } catch (err) {
      console.error('Update wedding settings error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// ── Tasks ──

router.get('/tasks', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('SELECT * FROM wedding_tasks ORDER BY is_completed ASC, due_date ASC NULLS LAST, id ASC');
    res.json({ tasks: rows });
  } catch (err) {
    console.error('Get wedding tasks error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/tasks',
  [
    body('title').trim().isLength({ min: 1, max: 160 }).withMessage('Task title is required'),
    body('stage').optional().isIn(VALID_STAGES),
    body('category').optional().trim().isLength({ max: 60 }),
    body('assigned_to').optional().trim().isLength({ max: 40 }),
    body('due_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/),
    body('notes').optional().trim().isLength({ max: 500 }),
    body('link').optional().trim().isLength({ max: 255 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { title, stage = '6-3m', category = 'Other', assigned_to = 'together', due_date = null, notes = '', link = '' } = req.body;
      const { rows } = await db.query(
        `INSERT INTO wedding_tasks (title, stage, category, assigned_to, due_date, notes, link)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [title, stage, category, assigned_to, due_date || null, notes, link]
      );
      res.status(201).json({ task: rows[0] });
    } catch (err) {
      console.error('Create wedding task error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.post('/tasks/seed-defaults', async (req, res) => {
  try {
    const db = getDb();
    const { rows: existing } = await db.query('SELECT COUNT(*)::int AS count FROM wedding_tasks');
    if (existing[0].count > 0) {
      return res.status(400).json({ error: 'Checklist already has tasks.' });
    }

    for (const task of DEFAULT_WEDDING_TASKS) {
      await db.query(
        'INSERT INTO wedding_tasks (title, stage, category, assigned_to) VALUES ($1, $2, $3, $4)',
        [task.title, task.stage, task.category, task.assigned_to]
      );
    }

    const { rows: tasks } = await db.query('SELECT * FROM wedding_tasks ORDER BY id ASC');
    res.status(201).json({ tasks, count: tasks.length });
  } catch (err) {
    console.error('Seed wedding tasks error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/tasks/:id',
  [
    param('id').isInt().toInt(),
    body('title').optional().trim().isLength({ min: 1, max: 160 }),
    body('stage').optional().isIn(VALID_STAGES),
    body('category').optional().trim().isLength({ max: 60 }),
    body('assigned_to').optional().trim().isLength({ max: 40 }),
    body('due_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/),
    body('notes').optional().trim().isLength({ max: 500 }),
    body('link').optional().trim().isLength({ max: 255 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { rows: existingRows } = await db.query('SELECT * FROM wedding_tasks WHERE id = $1', [req.params.id]);
      if (existingRows.length === 0) return res.status(404).json({ error: 'Task not found' });
      const cur = existingRows[0];

      const { rows } = await db.query(
        `UPDATE wedding_tasks
         SET title = $1, stage = $2, category = $3, assigned_to = $4, due_date = $5, notes = $6, link = $7
         WHERE id = $8 RETURNING *`,
        [
          req.body.title ?? cur.title,
          req.body.stage ?? cur.stage,
          req.body.category ?? cur.category,
          req.body.assigned_to ?? cur.assigned_to,
          req.body.due_date !== undefined ? (req.body.due_date || null) : cur.due_date,
          req.body.notes ?? cur.notes,
          req.body.link ?? cur.link,
          req.params.id
        ]
      );
      res.json({ task: rows[0] });
    } catch (err) {
      console.error('Update wedding task error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.patch('/tasks/:id/toggle', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows: existingRows } = await db.query('SELECT * FROM wedding_tasks WHERE id = $1', [req.params.id]);
    if (existingRows.length === 0) return res.status(404).json({ error: 'Task not found' });
    const cur = existingRows[0];
    const nextDone = !cur.is_completed;

    const { rows } = await db.query(
      `UPDATE wedding_tasks
       SET is_completed = $1, completed_by = $2, completed_at = $3
       WHERE id = $4 RETURNING *`,
      [nextDone, nextDone ? req.user.id : null, nextDone ? new Date().toISOString() : null, req.params.id]
    );

    if (nextDone) {
      await db.query(
        'INSERT INTO activity_logs (user_id, action_type, description, metadata, created_at) VALUES ($1, $2, $3, $4, $5)',
        [req.user.id, 'WEDDING_TASK_COMPLETED', `${req.user.username} completed wedding task: ${cur.title}`, JSON.stringify({ task_id: cur.id }), new Date().toISOString()]
      );

      sendPushToPartner(req.user.id, {
        title: 'Wedding Checklist 💍',
        body: `${req.user.username} completed: ${cur.title}`,
        url: '/wedding'
      }).catch(() => {});
    }

    res.json({ task: rows[0] });
  } catch (err) {
    console.error('Toggle wedding task error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/tasks/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_tasks WHERE id = $1 RETURNING id', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Task not found' });
    res.json({ message: 'Task deleted' });
  } catch (err) {
    console.error('Delete wedding task error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Vendors ──

router.get('/vendors', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('SELECT * FROM wedding_vendors ORDER BY due_date ASC NULLS LAST, id DESC');
    res.json({ vendors: rows });
  } catch (err) {
    console.error('Get wedding vendors error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/vendors',
  [
    body('name').trim().isLength({ min: 1, max: 120 }).withMessage('Vendor name is required'),
    body('category').optional().trim().isLength({ max: 60 }),
    body('status').optional().isIn(VALID_VENDOR_STATUSES),
    body('total_price').optional().isInt({ min: 0 }),
    body('paid_amount').optional().isInt({ min: 0 }),
    body('due_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/),
    body('contact_info').optional().trim().isLength({ max: 120 }),
    body('link').optional().trim().isLength({ max: 255 }),
    body('notes').optional().trim().isLength({ max: 500 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const {
        name, category = 'Other', status = 'shortlist',
        total_price = 0, paid_amount = 0, due_date = null,
        contact_info = '', link = '', notes = ''
      } = req.body;

      let computedStatus = status;
      if (Number(total_price) > 0 && Number(paid_amount) >= Number(total_price)) {
        computedStatus = 'paid_off';
      } else if (Number(paid_amount) > 0 && status === 'shortlist') {
        computedStatus = 'dp_paid';
      }

      const { rows } = await db.query(
        `INSERT INTO wedding_vendors (name, category, status, total_price, paid_amount, due_date, contact_info, link, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
        [name, category, computedStatus, Number(total_price), Number(paid_amount), due_date || null, contact_info, link, notes]
      );

      await db.query(
        'INSERT INTO activity_logs (user_id, action_type, description, metadata, created_at) VALUES ($1, $2, $3, $4, $5)',
        [req.user.id, 'WEDDING_VENDOR_UPDATED', `${req.user.username} added wedding vendor: ${name} (${category})`, JSON.stringify({ vendor_id: rows[0].id }), new Date().toISOString()]
      );

      res.status(201).json({ vendor: rows[0] });
    } catch (err) {
      console.error('Create wedding vendor error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.put('/vendors/:id',
  [
    param('id').isInt().toInt(),
    body('name').optional().trim().isLength({ min: 1, max: 120 }),
    body('category').optional().trim().isLength({ max: 60 }),
    body('status').optional().isIn(VALID_VENDOR_STATUSES),
    body('total_price').optional().isInt({ min: 0 }),
    body('paid_amount').optional().isInt({ min: 0 }),
    body('due_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/),
    body('contact_info').optional().trim().isLength({ max: 120 }),
    body('link').optional().trim().isLength({ max: 255 }),
    body('notes').optional().trim().isLength({ max: 500 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { rows: existingRows } = await db.query('SELECT * FROM wedding_vendors WHERE id = $1', [req.params.id]);
      if (existingRows.length === 0) return res.status(404).json({ error: 'Vendor not found' });
      const cur = existingRows[0];

      const total_price = req.body.total_price !== undefined ? Number(req.body.total_price) : cur.total_price;
      const paid_amount = req.body.paid_amount !== undefined ? Number(req.body.paid_amount) : cur.paid_amount;
      let status = req.body.status ?? cur.status;
      if (status !== 'cancelled' && total_price > 0 && paid_amount >= total_price) {
        status = 'paid_off';
      }

      const { rows } = await db.query(
        `UPDATE wedding_vendors
         SET name = $1, category = $2, status = $3, total_price = $4, paid_amount = $5,
             due_date = $6, contact_info = $7, link = $8, notes = $9
         WHERE id = $10 RETURNING *`,
        [
          req.body.name ?? cur.name,
          req.body.category ?? cur.category,
          status,
          total_price,
          paid_amount,
          req.body.due_date !== undefined ? (req.body.due_date || null) : cur.due_date,
          req.body.contact_info ?? cur.contact_info,
          req.body.link ?? cur.link,
          req.body.notes ?? cur.notes,
          req.params.id
        ]
      );
      res.json({ vendor: rows[0] });
    } catch (err) {
      console.error('Update wedding vendor error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.post('/vendors/:id/pay',
  [
    param('id').isInt().toInt(),
    body('amount').isInt({ min: 1 }).withMessage('Payment amount must be positive')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { rows: existingRows } = await db.query('SELECT * FROM wedding_vendors WHERE id = $1', [req.params.id]);
      if (existingRows.length === 0) return res.status(404).json({ error: 'Vendor not found' });
      const cur = existingRows[0];

      const newPaid = Number(cur.paid_amount) + Number(req.body.amount);
      const nextStatus = cur.total_price > 0 && newPaid >= cur.total_price ? 'paid_off' : 'dp_paid';

      const { rows } = await db.query(
        'UPDATE wedding_vendors SET paid_amount = $1, status = $2 WHERE id = $3 RETURNING *',
        [newPaid, nextStatus, req.params.id]
      );

      let syncedFinanceEntry = null;
      if (req.body.sync_to_finance) {
        const today = new Date().toISOString().split('T')[0];
        const finRes = await db.query(
          `INSERT INTO finance_entries (user_id, amount, type, category, note, date, split_type, created_at)
           VALUES ($1, $2, 'expense', 'Other', $3, $4, 'shared', $5) RETURNING *`,
          [req.user.id, Number(req.body.amount), `Wedding Vendor: ${cur.name} (${cur.category})`, today, new Date().toISOString()]
        );
        syncedFinanceEntry = finRes.rows[0];
      }

      await db.query(
        'INSERT INTO activity_logs (user_id, action_type, description, metadata, created_at) VALUES ($1, $2, $3, $4, $5)',
        [
          req.user.id,
          'WEDDING_VENDOR_UPDATED',
          `${req.user.username} recorded payment Rp ${Number(req.body.amount).toLocaleString('id-ID')} for ${cur.name}`,
          JSON.stringify({ vendor_id: cur.id, amount: Number(req.body.amount), synced_to_finance: Boolean(syncedFinanceEntry) }),
          new Date().toISOString()
        ]
      );

      res.json({ vendor: rows[0], syncedFinanceEntry });
    } catch (err) {
      console.error('Record vendor payment error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.delete('/vendors/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_vendors WHERE id = $1 RETURNING id', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Vendor not found' });
    res.json({ message: 'Vendor deleted' });
  } catch (err) {
    console.error('Delete wedding vendor error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Guests ──

router.get('/guests', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('SELECT * FROM wedding_guests ORDER BY side ASC, name ASC');
    res.json({ guests: rows });
  } catch (err) {
    console.error('Get wedding guests error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/guests',
  [
    body('name').trim().isLength({ min: 1, max: 120 }).withMessage('Guest name is required'),
    body('side').optional().isIn(VALID_SIDES),
    body('pax').optional().isInt({ min: 1, max: 50 }),
    body('invitation_status').optional().isIn(VALID_INVITE_STATUSES),
    body('notes').optional().trim().isLength({ max: 300 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { name, side = 'mutual', pax = 1, invitation_status = 'planned', notes = '' } = req.body;
      const { rows } = await db.query(
        'INSERT INTO wedding_guests (name, side, pax, invitation_status, notes) VALUES ($1, $2, $3, $4, $5) RETURNING *',
        [name, side, Number(pax), invitation_status, notes]
      );
      res.status(201).json({ guest: rows[0] });
    } catch (err) {
      console.error('Create wedding guest error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.put('/guests/:id',
  [
    param('id').isInt().toInt(),
    body('name').optional().trim().isLength({ min: 1, max: 120 }),
    body('side').optional().isIn(VALID_SIDES),
    body('pax').optional().isInt({ min: 1, max: 50 }),
    body('invitation_status').optional().isIn(VALID_INVITE_STATUSES),
    body('notes').optional().trim().isLength({ max: 300 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { rows: existingRows } = await db.query('SELECT * FROM wedding_guests WHERE id = $1', [req.params.id]);
      if (existingRows.length === 0) return res.status(404).json({ error: 'Guest not found' });
      const cur = existingRows[0];

      const { rows } = await db.query(
        `UPDATE wedding_guests
         SET name = $1, side = $2, pax = $3, invitation_status = $4, notes = $5
         WHERE id = $6 RETURNING *`,
        [
          req.body.name ?? cur.name,
          req.body.side ?? cur.side,
          req.body.pax !== undefined ? Number(req.body.pax) : cur.pax,
          req.body.invitation_status ?? cur.invitation_status,
          req.body.notes ?? cur.notes,
          req.params.id
        ]
      );
      res.json({ guest: rows[0] });
    } catch (err) {
      console.error('Update wedding guest error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.delete('/guests/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_guests WHERE id = $1 RETURNING id', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Guest not found' });
    res.json({ message: 'Guest deleted' });
  } catch (err) {
    console.error('Delete wedding guest error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Pre-Marriage Discussion Notes ──

const DEFAULT_PREMARRIAGE_TOPICS = [
  { topic: 'Finances After Marriage 💰', content: 'How we combine or split accounts, monthly savings targets, emergency fund, and family support.' },
  { topic: 'Living Arrangement 🏡', content: 'Where we want to live, rent vs buy plan, and timeline for our first home.' },
  { topic: 'Family & Boundaries 🤝', content: 'Visiting schedules, holiday traditions, and how we handle family advice together.' },
  { topic: 'Daily Chores & Roles 🧹', content: 'Cooking, cleaning, groceries, bills — keeping daily life fair and stress-free.' },
  { topic: 'Future & Kids Plan 🌱', content: 'Timeline, parenting values, career goals, and dream trips together.' }
];

router.get('/notes', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(`
      SELECT n.*, u.username AS updated_by_username, u.display_name AS updated_by_name
      FROM wedding_notes n
      LEFT JOIN users u ON n.updated_by = u.id
      ORDER BY n.id ASC
    `);
    res.json({ notes: rows });
  } catch (err) {
    console.error('Get wedding notes error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/notes/seed-defaults', async (req, res) => {
  try {
    const db = getDb();
    const { rows: existing } = await db.query('SELECT COUNT(*)::int AS count FROM wedding_notes');
    if (existing[0].count > 0) {
      return res.status(400).json({ error: 'Discussion notes already exist.' });
    }
    for (const item of DEFAULT_PREMARRIAGE_TOPICS) {
      await db.query(
        'INSERT INTO wedding_notes (topic, content, updated_by) VALUES ($1, $2, $3)',
        [item.topic, item.content, req.user.id]
      );
    }
    const { rows: notes } = await db.query('SELECT * FROM wedding_notes ORDER BY id ASC');
    res.status(201).json({ notes, count: notes.length });
  } catch (err) {
    console.error('Seed wedding notes error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/notes',
  [
    body('topic').trim().isLength({ min: 1, max: 120 }).withMessage('Topic is required'),
    body('content').optional().trim().isLength({ max: 4000 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const { rows } = await db.query(
        'INSERT INTO wedding_notes (topic, content, updated_by) VALUES ($1, $2, $3) RETURNING *',
        [req.body.topic, req.body.content || '', req.user.id]
      );
      res.status(201).json({ note: rows[0] });
    } catch (err) {
      console.error('Create wedding note error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.put('/notes/:id',
  [
    param('id').isInt().toInt(),
    body('topic').optional().trim().isLength({ min: 1, max: 120 }),
    body('content').optional().trim().isLength({ max: 4000 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const { rows: curRows } = await db.query('SELECT * FROM wedding_notes WHERE id = $1', [req.params.id]);
      if (!curRows.length) return res.status(404).json({ error: 'Note not found' });
      const cur = curRows[0];
      const { rows } = await db.query(
        'UPDATE wedding_notes SET topic = $1, content = $2, updated_by = $3, updated_at = NOW() WHERE id = $4 RETURNING *',
        [req.body.topic ?? cur.topic, req.body.content ?? cur.content, req.user.id, req.params.id]
      );
      res.json({ note: rows[0] });
    } catch (err) {
      console.error('Update wedding note error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.delete('/notes/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_notes WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Note not found' });
    res.json({ message: 'Note deleted' });
  } catch (err) {
    console.error('Delete wedding note error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
