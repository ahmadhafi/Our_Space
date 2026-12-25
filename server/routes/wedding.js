/**
 * Wedding Hub Routes — "Road to Marriage" planning module
 * Integrates with existing finance_goals, users.split_ratio_percent,
 * activity_logs, and push notifications.
 */

const express = require('express');
const router = express.Router();
const multer = require('multer');
const { body, param, validationResult } = require('express-validator');
const { getDb } = require('../db/connection');
const { authenticateToken } = require('../middleware/auth');
const { sendPushToPartner } = require('../services/pushService');
const { saveMedia, deleteMedia } = require('../services/storage');
const { aiChatLimiter } = require('../middleware/rateLimit');

const ALLOWED_ATTACHMENT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'application/pdf'
]);
const ALLOWED_ATTACHMENT_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif', '.pdf']);

const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = require('path').extname(file.originalname || '').toLowerCase();
    if (ALLOWED_ATTACHMENT_MIMES.has(file.mimetype) && (!ext || ALLOWED_ATTACHMENT_EXTS.has(ext))) {
      return cb(null, true);
    }
    return cb(new Error('File type not allowed. Only JPG, PNG, WEBP, GIF, HEIC images and PDF files are permitted.'));
  }
});

const VALID_STAGES = ['lamaran', '12-6m', '6-3m', '3-1m', 'final-month'];
const VALID_VENDOR_STATUSES = ['shortlist', 'booked', 'dp_paid', 'paid_off', 'cancelled'];
const VALID_SIDES = ['groom', 'bride', 'mutual', 'family', 'work'];
const VALID_INVITE_STATUSES = ['planned', 'invited', 'confirmed', 'declined'];
const VALID_NOTE_TYPES = ['meeting', 'agreement', 'idea'];
const VALID_NOTE_PHASES = ['lamaran', 'wedding', 'general'];

const DEFAULT_LAMARAN_TASKS = [
  { title: 'Pertemuan 2 keluarga & sepakati tanggal Lamaran', stage: 'lamaran', category: 'Family', assigned_to: 'together' },
  { title: 'Pilih & beli Cincin Tunangan / Lamaran', stage: 'lamaran', category: 'Seserahan', assigned_to: 'together' },
  { title: 'Susun daftar isi Seserahan & Hantaran Lamaran', stage: 'lamaran', category: 'Seserahan', assigned_to: 'together' },
  { title: 'Siapkan busana Lamaran pasangan & keluarga inti', stage: 'lamaran', category: 'Attire', assigned_to: 'together' },
  { title: 'Pesan Catering / konsumsi acara Lamaran', stage: 'lamaran', category: 'Vendor', assigned_to: 'together' },
  { title: 'Booking Dekorasi & Backdrop Lamaran', stage: 'lamaran', category: 'Vendor', assigned_to: 'together' },
  { title: 'Booking Fotografer / Dokumentasi Lamaran', stage: 'lamaran', category: 'Vendor', assigned_to: 'together' },
  { title: 'Siapkan susunan acara, MC keluarga & souvenir', stage: 'lamaran', category: 'Other', assigned_to: 'together' }
];

const DEFAULT_SESERAHAN_ITEMS = [
  { event_phase: 'lamaran', section: 'Ibadah', item_name: 'Seperangkat Alat Sholat (Mukena, Sajadah, Al-Quran)', category: 'Ibadah', estimated_price: 850000 },
  { event_phase: 'lamaran', section: 'Skincare & Makeup', item_name: 'Skincare & Makeup Set', category: 'Skincare & Makeup', estimated_price: 1500000 },
  { event_phase: 'lamaran', section: 'Fashion', item_name: 'Tas & Sepatu / Heels', category: 'Fashion', estimated_price: 1800000 },
  { event_phase: 'lamaran', section: 'Fashion', item_name: 'Pakaian / Kain Kebaya & Batik', category: 'Fashion', estimated_price: 1200000 },
  { event_phase: 'lamaran', section: 'Perhiasan', item_name: 'Perhiasan / Cincin Lamaran', category: 'Perhiasan', estimated_price: 4500000 },
  { event_phase: 'lamaran', section: 'Konsumsi & Hantaran', item_name: 'Parcel Buah, Kue Tradisional & Hantaran', category: 'Konsumsi & Hantaran', estimated_price: 900000 }
];

const DEFAULT_WEDDING_SESERAHAN_ITEMS = [
  { event_phase: 'wedding', section: 'Mahar', item_name: 'Mahar Pernikahan (Emas / Uang Tunai + Bingkai)', category: 'Mahar', estimated_price: 5000000 },
  { event_phase: 'wedding', section: 'Perhiasan', item_name: 'Cincin Nikah Pasangan', category: 'Perhiasan', estimated_price: 6000000 },
  { event_phase: 'wedding', section: 'Ibadah', item_name: 'Seperangkat Alat Sholat & Al-Quran Eksklusif', category: 'Ibadah', estimated_price: 1000000 },
  { event_phase: 'wedding', section: 'Fashion & Busana', item_name: 'Tas Pesta, Heels & Kain Batik / Kebaya', category: 'Fashion & Busana', estimated_price: 2500000 },
  { event_phase: 'wedding', section: 'Perawatan & Parfum', item_name: 'Body Care, Skincare & Parfum Couple', category: 'Perawatan & Parfum', estimated_price: 1800000 },
  { event_phase: 'wedding', section: 'Kotak & Dekorasi', item_name: 'Sewa Box Akrilik & Hias Seserahan', category: 'Kotak & Dekorasi', estimated_price: 1200000 }
];

const DEFAULT_BUDGET_ITEMS = {
  lamaran: [
    { category: 'Lamaran', item_name: 'Konsumsi / Catering Lamaran', planned_amount: 6000000, notes: 'Estimasi keluarga inti' },
    { category: 'Dekorasi', item_name: 'Backdrop & Dekorasi Lamaran', planned_amount: 3000000, notes: '' },
    { category: 'MUA & Busana', item_name: 'Busana & MUA Lamaran', planned_amount: 3500000, notes: '' },
    { category: 'Foto & Video', item_name: 'Dokumentasi Lamaran', planned_amount: 2500000, notes: '' },
    { category: 'Seserahan & Mahar', item_name: 'Seserahan & Cincin Lamaran', planned_amount: 10000000, notes: '' }
  ],
  wedding: [
    { category: 'Venue / Gedung', item_name: 'Venue / Gedung Akad & Resepsi', planned_amount: 30000000, notes: '' },
    { category: 'Catering', item_name: 'Catering & Gubukan', planned_amount: 55000000, notes: '' },
    { category: 'Dekorasi', item_name: 'Pelaminan & Dekorasi', planned_amount: 18000000, notes: '' },
    { category: 'MUA & Busana', item_name: 'MUA, Gaun & Busana Keluarga', planned_amount: 15000000, notes: '' },
    { category: 'Foto & Video', item_name: 'Dokumentasi Foto & Video', planned_amount: 10000000, notes: '' },
    { category: 'Seserahan & Mahar', item_name: 'Mahar, Cincin & Seserahan', planned_amount: 15000000, notes: '' },
    { category: 'Undangan & Souvenir', item_name: 'Undangan Digital/Cetak & Souvenir', planned_amount: 5000000, notes: '' },
    { category: 'Admin / KUA', item_name: 'Administrasi KUA & Buffer Darurat', planned_amount: 5000000, notes: '' }
  ]
};

function sanitizeEcommerceUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  // Allow https:// or http:// only (prevent javascript: / data: XSS)
  if (/^https?:\/\//i.test(s)) return s.slice(0, 500);
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(s)) return `https://${s}`.slice(0, 500);
  return null; // invalid URL
}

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

async function syncBreakdownBudgetIfAuto(db, phase) {
  const settings = await ensureSettingsRow(db);
  const col = phase === 'lamaran' ? 'lamaran_budget' : 'target_budget';
  const modeCol = phase === 'lamaran' ? 'lamaran_budget_mode' : 'wedding_budget_mode';
  if (settings[modeCol] !== 'breakdown') return settings;
  const { rows } = await db.query(
    'SELECT COALESCE(SUM(planned_amount), 0)::bigint AS total FROM wedding_budget_items WHERE event_phase = $1',
    [phase]
  );
  const total = Number(rows[0]?.total || 0);
  const { rows: updated } = await db.query(
    `UPDATE wedding_settings SET ${col} = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
    [total, settings.id]
  );
  return updated[0];
}

// Helper: compute separate Wedding Finance ledger analytics
async function buildWeddingFinanceSummary(db) {
  const { rows } = await db.query(`
    SELECT wt.*, u.username, u.display_name, u.avatar
    FROM wedding_transactions wt
    JOIN users u ON wt.user_id = u.id
    ORDER BY wt.date DESC, wt.id DESC
  `);

  const transactions = rows.map(r => ({ ...r, amount: Number(r.amount || 0) }));
  const totalIncome = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpense = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const netBalance = totalIncome - totalExpense;
  const lamaranSpent = transactions
    .filter(t => t.type === 'expense' && t.event_phase === 'lamaran')
    .reduce((s, t) => s + t.amount, 0);
  const weddingSpent = transactions
    .filter(t => t.type === 'expense' && t.event_phase !== 'lamaran')
    .reduce((s, t) => s + t.amount, 0);

  const expensePctOfIncome = totalIncome > 0 ? Math.min(100, Math.round((totalExpense / totalIncome) * 100)) : 0;
  const savedPctOfIncome = totalIncome > 0 ? Math.max(0, 100 - expensePctOfIncome) : 0;

  const contribMap = {};
  for (const t of transactions.filter(x => x.type === 'income')) {
    const key = t.display_name || t.username;
    contribMap[key] = (contribMap[key] || 0) + t.amount;
  }
  const contributionByUser = Object.entries(contribMap)
    .map(([name, amount]) => ({
      name,
      amount,
      percentage: totalIncome > 0 ? Math.round((amount / totalIncome) * 100) : 0
    }))
    .sort((a, b) => b.amount - a.amount);

  const catMap = {};
  for (const t of transactions.filter(x => x.type === 'expense')) {
    const key = t.category || 'Other';
    catMap[key] = (catMap[key] || 0) + t.amount;
  }
  const expenseByCategory = Object.entries(catMap)
    .map(([name, value]) => ({
      name,
      value,
      percentage: totalExpense > 0 ? Math.round((value / totalExpense) * 100) : 0
    }))
    .sort((a, b) => b.value - a.value);

  return {
    transactions,
    summary: {
      totalIncome,
      totalExpense,
      netBalance,
      lamaranSpent,
      weddingSpent,
      expensePctOfIncome,
      savedPctOfIncome,
      contributionByUser,
      expenseByCategory
    }
  };
}

// GET /api/wedding/overview
router.get('/overview', async (req, res) => {
  try {
    const db = getDb();
    const settings = await ensureSettingsRow(db);

    const { rows: users } = await db.query(
      'SELECT id, username, display_name, avatar, split_ratio_percent FROM users ORDER BY id ASC'
    );
    const { rows: goals } = await db.query(
      'SELECT id, title, target_amount, current_amount, deadline, type FROM finance_goals ORDER BY created_at DESC'
    );
    const linkedGoal = settings.linked_goal_id
      ? goals.find(g => g.id === settings.linked_goal_id) || null
      : null;

    const [tasksRes, vendorsRes, guestsRes, invSumRes, seserahanRes, weddingFin] = await Promise.all([
      db.query('SELECT * FROM wedding_tasks ORDER BY due_date ASC NULLS LAST, id ASC'),
      db.query('SELECT * FROM wedding_vendors ORDER BY due_date ASC NULLS LAST, id ASC'),
      db.query('SELECT * FROM wedding_guests'),
      db.query('SELECT COALESCE(SUM(current_value), 0) AS total FROM investments WHERE include_in_wedding = TRUE'),
      db.query('SELECT * FROM wedding_seserahan'),
      buildWeddingFinanceSummary(db)
    ]);

    const tasks = tasksRes.rows;
    const vendors = vendorsRes.rows;
    const guests = guestsRes.rows;
    const investmentSaved = Number(invSumRes.rows[0]?.total || 0);
    const seserahan = seserahanRes.rows;

    // Dual countdown math (Lamaran + Wedding)
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let lamaranDaysRemaining = null;
    if (settings.engagement_date) {
      const lamaranTarget = new Date(`${settings.engagement_date}T00:00:00`);
      lamaranDaysRemaining = Math.ceil((lamaranTarget.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    }

    let daysRemaining = null;
    let monthsRemaining = null;
    if (settings.wedding_date) {
      const target = new Date(`${settings.wedding_date}T00:00:00`);
      const diffMs = target.getTime() - today.getTime();
      daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
      monthsRemaining = Math.max(0, daysRemaining / 30.44);
    }

    // Separate Lamaran + Wedding budgets + combined funding
    const lamaranBudget = Number(settings.lamaran_budget || 0);
    const weddingBudget = Number(settings.target_budget || 0);
    const effectiveTarget = (lamaranBudget + weddingBudget) > 0
      ? (lamaranBudget + weddingBudget)
      : Number(linkedGoal?.target_amount || 0);

    const goalSaved = Number(linkedGoal?.current_amount || 0);
    const ledgerIncome = weddingFin.summary.totalIncome;
    const savedAmount = goalSaved + investmentSaved + ledgerIncome;
    const savingsRemaining = Math.max(0, effectiveTarget - savedAmount);
    const savingsProgressPct = effectiveTarget > 0
      ? Math.min(100, Math.round((savedAmount / effectiveTarget) * 100))
      : 0;

    let monthlyRequired = 0;
    let perPersonMonthly = [];
    let paceStatus = 'no_date';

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

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter(t => t.is_completed).length;
    const tasksProgressPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    const activeVendors = vendors.filter(v => v.status !== 'cancelled');
    const bookedVendors = activeVendors.filter(v => ['booked', 'dp_paid', 'paid_off'].includes(v.status));
    const vendorCommitted = bookedVendors.reduce((s, v) => s + Number(v.total_price || 0), 0);
    const vendorPaid = bookedVendors.reduce((s, v) => s + Number(v.paid_amount || 0), 0);
    const vendorRemaining = Math.max(0, vendorCommitted - vendorPaid);

    const totalInvitations = guests.length;
    const totalPax = guests
      .filter(g => g.invitation_status !== 'declined')
      .reduce((s, g) => s + Number(g.pax || 1), 0);
    const confirmedPax = guests
      .filter(g => g.invitation_status === 'confirmed')
      .reduce((s, g) => s + Number(g.pax || 1), 0);
    const estimatedCateringCost = totalPax * Number(settings.catering_cost_per_pax || 0);

    const seserahanSummary = {
      totalItems: seserahan.length,
      boughtOrWrapped: seserahan.filter(s => s.status === 'bought' || s.status === 'wrapped').length,
      totalEstimated: seserahan.reduce((s, i) => s + Number(i.estimated_price || 0), 0),
      totalActual: seserahan.reduce((s, i) => s + Number(i.actual_price || 0), 0)
    };

    let readinessPct = 0;
    if (effectiveTarget > 0 && totalTasks > 0) {
      readinessPct = Math.round(savingsProgressPct * 0.6 + tasksProgressPct * 0.4);
    } else if (effectiveTarget > 0) {
      readinessPct = savingsProgressPct;
    } else if (totalTasks > 0) {
      readinessPct = tasksProgressPct;
    }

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
        lamaranDaysRemaining,
        daysRemaining,
        monthsRemaining: monthsRemaining !== null ? Number(monthsRemaining.toFixed(1)) : null,
        weddingDate: settings.wedding_date,
        engagementDate: settings.engagement_date
      },
      savings: {
        target: effectiveTarget,
        lamaranBudget,
        weddingBudget,
        lamaranBudgetMode: settings.lamaran_budget_mode || 'manual',
        weddingBudgetMode: settings.wedding_budget_mode || 'manual',
        saved: savedAmount,
        goalSaved,
        investmentSaved,
        ledgerIncome,
        remaining: savingsRemaining,
        progressPct: savingsProgressPct,
        monthlyRequired,
        perPersonMonthly,
        paceStatus
      },
      weddingFinance: weddingFin.summary,
      seserahanSummary,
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
    body('lamaran_budget').optional().isInt({ min: 0 }).withMessage('Lamaran budget must be non-negative'),
    body('lamaran_budget_mode').optional().isIn(['manual', 'breakdown']),
    body('wedding_budget_mode').optional().isIn(['manual', 'breakdown']),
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
      let target_budget = req.body.target_budget !== undefined ? Number(req.body.target_budget) : Number(existing.target_budget || 0);
      let lamaran_budget = req.body.lamaran_budget !== undefined ? Number(req.body.lamaran_budget) : Number(existing.lamaran_budget || 0);
      const lamaran_budget_mode = req.body.lamaran_budget_mode !== undefined ? req.body.lamaran_budget_mode : (existing.lamaran_budget_mode || 'manual');
      const wedding_budget_mode = req.body.wedding_budget_mode !== undefined ? req.body.wedding_budget_mode : (existing.wedding_budget_mode || 'manual');
      const linked_goal_id = req.body.linked_goal_id !== undefined
        ? (req.body.linked_goal_id === null || req.body.linked_goal_id === '' ? null : Number(req.body.linked_goal_id))
        : existing.linked_goal_id;
      const catering_cost_per_pax = req.body.catering_cost_per_pax !== undefined
        ? Number(req.body.catering_cost_per_pax)
        : existing.catering_cost_per_pax;
      const notes = req.body.notes !== undefined ? req.body.notes : existing.notes;

      if (lamaran_budget_mode === 'breakdown') {
        const sumRes = await db.query(
          "SELECT COALESCE(SUM(planned_amount), 0)::bigint AS total FROM wedding_budget_items WHERE event_phase = 'lamaran'"
        );
        lamaran_budget = Number(sumRes.rows[0]?.total || 0);
      }
      if (wedding_budget_mode === 'breakdown') {
        const sumRes = await db.query(
          "SELECT COALESCE(SUM(planned_amount), 0)::bigint AS total FROM wedding_budget_items WHERE event_phase = 'wedding'"
        );
        target_budget = Number(sumRes.rows[0]?.total || 0);
      }

      const { rows } = await db.query(
        `UPDATE wedding_settings
         SET title = $1, wedding_date = $2, engagement_date = $3, target_budget = $4,
             lamaran_budget = $5, lamaran_budget_mode = $6, wedding_budget_mode = $7,
             linked_goal_id = $8, catering_cost_per_pax = $9, notes = $10, updated_at = NOW()
         WHERE id = $11
         RETURNING *`,
        [title, wedding_date, engagement_date, target_budget, lamaran_budget, lamaran_budget_mode, wedding_budget_mode, linked_goal_id, catering_cost_per_pax, notes, existing.id]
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
      const { title, stage = 'lamaran', category = 'Other', assigned_to = 'together', due_date = null, notes = '', link = '' } = req.body;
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

router.post('/tasks/seed-lamaran', async (req, res) => {
  try {
    const db = getDb();
    const { rows: existing } = await db.query("SELECT COUNT(*)::int AS count FROM wedding_tasks WHERE stage = 'lamaran'");
    if (existing[0].count > 0) {
      return res.status(400).json({ error: 'Lamaran checklist already has tasks.' });
    }

    for (const task of DEFAULT_LAMARAN_TASKS) {
      await db.query(
        'INSERT INTO wedding_tasks (title, stage, category, assigned_to) VALUES ($1, $2, $3, $4)',
        [task.title, task.stage, task.category, task.assigned_to]
      );
    }

    const { rows: tasks } = await db.query("SELECT * FROM wedding_tasks WHERE stage = 'lamaran' ORDER BY id ASC");
    res.status(201).json({ tasks, count: tasks.length });
  } catch (err) {
    console.error('Seed lamaran tasks error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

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

      // Always record vendor payment into the separate Wedding Finance ledger (never mixes into daily finance unless explicitly requested)
      const today = new Date().toISOString().split('T')[0];
      const wedTxRes = await db.query(
        `INSERT INTO wedding_transactions (user_id, type, event_phase, category, amount, date, note, vendor_id)
         VALUES ($1, 'expense', $2, $3, $4, $5, $6, $7) RETURNING *`,
        [
          req.user.id,
          cur.event_phase === 'lamaran' ? 'lamaran' : 'wedding',
          cur.category || 'Vendor',
          Number(req.body.amount),
          today,
          `Payment: ${cur.name}`,
          cur.id
        ]
      );
      const weddingTransaction = wedTxRes.rows[0];

      let syncedFinanceEntry = null;
      if (req.body.sync_to_finance) {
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

// ── Notes, Meetings (MoM) & Pre-Marriage Alignment Hub ──

const DEFAULT_PREMARRIAGE_TOPICS = [
  { topic: 'Finances After Marriage', category: 'Finance', content: 'How we combine or split accounts, monthly savings targets, emergency fund, and family support.' },
  { topic: 'Living Arrangement', category: 'Living', content: 'Where we want to live, rent vs buy plan, and timeline for our first home.' },
  { topic: 'Family & Boundaries', category: 'Family', content: 'Visiting schedules, holiday traditions, and how we handle family advice together.' },
  { topic: 'Daily Chores & Roles', category: 'General', content: 'Cooking, cleaning, groceries, bills — keeping daily life fair and stress-free.' },
  { topic: 'Future & Kids Plan', category: 'Future', content: 'Timeline, parenting values, career goals, and dream trips together.' }
];

function sanitizeActionItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((i) => i && typeof i.text === 'string' && i.text.trim())
    .slice(0, 30)
    .map((i, idx) => ({
      id: String(i.id || `act-${Date.now()}-${idx}`),
      text: i.text.trim().slice(0, 200),
      assigned_to: String(i.assigned_to || 'together').slice(0, 40),
      due_date: i.due_date && /^\d{4}-\d{2}-\d{2}$/.test(String(i.due_date)) ? String(i.due_date) : null,
      done: Boolean(i.done),
      synced_task_id: i.synced_task_id ? Number(i.synced_task_id) : null
    }));
}

function sanitizeAttachments(atts) {
  if (!Array.isArray(atts)) return [];
  return atts
    .filter((a) => a && typeof a.url === 'string' && a.url.trim())
    .slice(0, 12)
    .map((a) => ({
      url: String(a.url).trim(),
      name: String(a.name || 'Attachment').slice(0, 120),
      mime: String(a.mime || 'application/octet-stream').slice(0, 80)
    }));
}

router.get('/notes', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(`
      SELECT n.*, u.username AS updated_by_username, u.display_name AS updated_by_name,
             v.name AS vendor_name, v.category AS vendor_category
      FROM wedding_notes n
      LEFT JOIN users u ON n.updated_by = u.id
      LEFT JOIN wedding_vendors v ON n.vendor_id = v.id
      ORDER BY n.is_pinned DESC, COALESCE(n.meeting_date, '') DESC, n.updated_at DESC, n.id DESC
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
        `INSERT INTO wedding_notes (topic, category, note_type, event_phase, content, updated_by)
         VALUES ($1, $2, 'agreement', 'general', $3, $4)`,
        [item.topic, item.category, item.content, req.user.id]
      );
    }
    const { rows: notes } = await db.query('SELECT * FROM wedding_notes ORDER BY id ASC');
    res.status(201).json({ notes, count: notes.length });
  } catch (err) {
    console.error('Seed wedding notes error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/wedding/notes/summarize — AI Meeting Summarizer (paste messy notes/WA chat -> clean Topic, Summary, Decisions & Action Items)
router.post(
  '/notes/summarize',
  aiChatLimiter,
  [body('rawText').trim().isLength({ min: 5, max: 8000 }).withMessage('Paste your meeting notes or chat first')],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    const rawText = req.body.rawText.trim();

    // Local heuristic fallback when Gemini is unavailable or in test mode
    const buildLocalSummary = () => {
      const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const topic = (lines[0] || 'Meeting Notes').replace(/^[-*•\d.)\s]+/, '').slice(0, 80);
      const decisionLines = lines.filter((l) => /sepakat|deal|fix|setuju|keputusan|final|pilih|ambil|decided|agreed/i.test(l));
      const actionLines = lines.filter((l) => /harus|perlu|tolong|cek|hubungi|beli|dp|bayar|follow up|todo|siapkan|book/i.test(l));
      return {
        aiPowered: false,
        topic,
        summary: lines.slice(0, 8).join('\n'),
        decisions: (decisionLines.length > 0 ? decisionLines : lines.slice(0, 3)).join('\n'),
        action_items: (actionLines.length > 0 ? actionLines : lines.slice(0, 2)).slice(0, 6).map((t, idx) => ({
          id: `act-${Date.now()}-${idx}`,
          text: t.replace(/^[-*•\d.)\s]+/, '').slice(0, 180),
          assigned_to: 'together',
          due_date: null,
          done: false,
          synced_task_id: null
        }))
      };
    };

    if (!process.env.GEMINI_API_KEY || process.env.NODE_ENV === 'test') {
      return res.json(buildLocalSummary());
    }

    try {
      const investmentsRouter = require('./investments');
      const callGemini = investmentsRouter.callGemini;
      if (typeof callGemini !== 'function') {
        return res.json(buildLocalSummary());
      }

      const prompt = `You are a wedding planning assistant for an Indonesian couple (Hafi & Lila).
Extract structured Meeting Minutes (MoM) from the raw notes / chat below. Reply in the SAME language as the input (Indonesian or English).

RAW NOTES:
${rawText}

Respond in JSON ONLY with this exact schema:
{
  "topic": "short clear meeting title (max 80 chars)",
  "summary": "concise bullet-point summary of what was discussed",
  "decisions": "newline-separated list of final decisions agreed upon",
  "action_items": ["short actionable follow-up task 1", "short actionable follow-up task 2"]
}`;

      const { text } = await callGemini(
        {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 1024 }
        },
        { mode: 'fast', timeoutMs: 18000 }
      );

      const parsed = JSON.parse(text);
      const actions = Array.isArray(parsed.action_items)
        ? parsed.action_items.filter((s) => typeof s === 'string' && s.trim()).slice(0, 10).map((s, idx) => ({
            id: `act-${Date.now()}-${idx}`,
            text: s.trim().slice(0, 180),
            assigned_to: 'together',
            due_date: null,
            done: false,
            synced_task_id: null
          }))
        : [];

      return res.json({
        aiPowered: true,
        topic: String(parsed.topic || 'Wedding Meeting').slice(0, 120),
        summary: String(parsed.summary || '').trim(),
        decisions: String(parsed.decisions || '').trim(),
        action_items: actions
      });
    } catch (err) {
      console.warn('AI meeting summarizer fallback:', err.message);
      return res.json(buildLocalSummary());
    }
  }
);

router.post('/notes',
  [
    body('topic').trim().isLength({ min: 1, max: 140 }).withMessage('Topic is required'),
    body('content').optional().trim().isLength({ max: 6000 }),
    body('category').optional().trim().isLength({ max: 50 }),
    body('note_type').optional().isIn(VALID_NOTE_TYPES),
    body('event_phase').optional().isIn(VALID_NOTE_PHASES),
    body('meeting_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/),
    body('location').optional().trim().isLength({ max: 200 }),
    body('attendees').optional().trim().isLength({ max: 300 }),
    body('decisions').optional().trim().isLength({ max: 4000 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const noteType = VALID_NOTE_TYPES.includes(req.body.note_type) ? req.body.note_type : 'agreement';
      const eventPhase = VALID_NOTE_PHASES.includes(req.body.event_phase) ? req.body.event_phase : 'wedding';
      const vendorId = req.body.vendor_id ? parseInt(req.body.vendor_id, 10) || null : null;
      const actionItems = sanitizeActionItems(req.body.action_items);
      const attachments = sanitizeAttachments(req.body.attachments);

      const { rows } = await db.query(
        `INSERT INTO wedding_notes
           (topic, category, note_type, event_phase, meeting_date, location, attendees, content, decisions, action_items, vendor_id, attachments, is_pinned, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12::jsonb, $13, $14)
         RETURNING *`,
        [
          req.body.topic.trim(),
          (req.body.category || 'General').trim(),
          noteType,
          eventPhase,
          req.body.meeting_date || null,
          (req.body.location || '').trim(),
          (req.body.attendees || '').trim(),
          req.body.content || '',
          req.body.decisions || '',
          JSON.stringify(actionItems),
          vendorId,
          JSON.stringify(attachments),
          Boolean(req.body.is_pinned),
          req.user.id
        ]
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
    body('topic').optional().trim().isLength({ min: 1, max: 140 }),
    body('content').optional().trim().isLength({ max: 6000 }),
    body('category').optional().trim().isLength({ max: 50 }),
    body('note_type').optional().isIn(VALID_NOTE_TYPES),
    body('event_phase').optional().isIn(VALID_NOTE_PHASES),
    body('meeting_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/),
    body('location').optional().trim().isLength({ max: 200 }),
    body('attendees').optional().trim().isLength({ max: 300 }),
    body('decisions').optional().trim().isLength({ max: 4000 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const { rows: curRows } = await db.query('SELECT * FROM wedding_notes WHERE id = $1', [req.params.id]);
      if (!curRows.length) return res.status(404).json({ error: 'Note not found' });
      const cur = curRows[0];

      const actionItems = req.body.action_items !== undefined ? sanitizeActionItems(req.body.action_items) : (cur.action_items || []);
      const attachments = req.body.attachments !== undefined ? sanitizeAttachments(req.body.attachments) : (cur.attachments || []);
      const vendorId = req.body.vendor_id !== undefined ? (req.body.vendor_id ? parseInt(req.body.vendor_id, 10) || null : null) : cur.vendor_id;

      const { rows } = await db.query(
        `UPDATE wedding_notes
         SET topic = $1, category = $2, note_type = $3, event_phase = $4,
             meeting_date = $5, location = $6, attendees = $7, content = $8,
             decisions = $9, action_items = $10::jsonb, vendor_id = $11,
             attachments = $12::jsonb, is_pinned = $13, updated_by = $14, updated_at = NOW()
         WHERE id = $15
         RETURNING *`,
        [
          req.body.topic ?? cur.topic,
          req.body.category ?? cur.category,
          req.body.note_type ?? cur.note_type,
          req.body.event_phase ?? cur.event_phase,
          req.body.meeting_date !== undefined ? (req.body.meeting_date || null) : cur.meeting_date,
          req.body.location !== undefined ? req.body.location : cur.location,
          req.body.attendees !== undefined ? req.body.attendees : cur.attendees,
          req.body.content !== undefined ? req.body.content : cur.content,
          req.body.decisions !== undefined ? req.body.decisions : cur.decisions,
          JSON.stringify(actionItems),
          vendorId,
          JSON.stringify(attachments),
          req.body.is_pinned !== undefined ? Boolean(req.body.is_pinned) : Boolean(cur.is_pinned),
          req.user.id,
          req.params.id
        ]
      );
      res.json({ note: rows[0] });
    } catch (err) {
      console.error('Update wedding note error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.patch('/notes/:id/pin', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(
      'UPDATE wedding_notes SET is_pinned = NOT is_pinned, updated_at = NOW() WHERE id = $1 RETURNING *',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Note not found' });
    res.json({ note: rows[0] });
  } catch (err) {
    console.error('Pin wedding note error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/wedding/notes/:id/sync-action — 1-Tap convert a meeting Action Item into a real Wedding Checklist task
router.post('/notes/:id/sync-action', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT * FROM wedding_notes WHERE id = $1', [req.params.id]);
    if (!curRows.length) return res.status(404).json({ error: 'Note not found' });
    const note = curRows[0];

    const actionId = String(req.body.action_id || '');
    const items = Array.isArray(note.action_items) ? [...note.action_items] : [];
    const idx = items.findIndex((i) => String(i.id) === actionId);
    if (idx === -1) return res.status(404).json({ error: 'Action item not found' });

    const item = items[idx];
    if (item.synced_task_id) {
      return res.json({ note, alreadySynced: true, taskId: item.synced_task_id });
    }

    const stage = note.event_phase === 'lamaran' ? 'lamaran' : '6-3m';
    const { rows: taskRows } = await db.query(
      `INSERT INTO wedding_tasks (title, stage, category, assigned_to, due_date, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        item.text.slice(0, 140),
        stage,
        note.category === 'Vendor' ? 'Vendor' : note.category === 'Family' ? 'Family' : 'Other',
        item.assigned_to || 'together',
        item.due_date || null,
        `From meeting: ${note.topic}`
      ]
    );

    items[idx] = { ...item, synced_task_id: taskRows[0].id };
    const { rows: updatedNotes } = await db.query(
      'UPDATE wedding_notes SET action_items = $1::jsonb, updated_by = $2, updated_at = NOW() WHERE id = $3 RETURNING *',
      [JSON.stringify(items), req.user.id, note.id]
    );

    res.status(201).json({ note: updatedNotes[0], task: taskRows[0] });
  } catch (err) {
    console.error('Sync meeting action to checklist error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/wedding/notes/:id/attachments — Upload a photo or PDF pricelist/floorplan to a meeting or note
router.post('/notes/:id/attachments', [param('id').isInt().toInt()], attachmentUpload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT * FROM wedding_notes WHERE id = $1', [req.params.id]);
    if (!curRows.length) return res.status(404).json({ error: 'Note not found' });

    const relPath = await saveMedia('wedding', req.file.originalname, req.file.buffer);
    const currentAtts = Array.isArray(curRows[0].attachments) ? curRows[0].attachments : [];
    const newAtt = {
      url: relPath,
      name: String(req.file.originalname || 'Attachment').slice(0, 120),
      mime: String(req.file.mimetype || 'application/octet-stream').slice(0, 80)
    };
    const nextAtts = [...currentAtts, newAtt].slice(0, 12);

    const { rows } = await db.query(
      'UPDATE wedding_notes SET attachments = $1::jsonb, updated_by = $2, updated_at = NOW() WHERE id = $3 RETURNING *',
      [JSON.stringify(nextAtts), req.user.id, req.params.id]
    );

    res.status(201).json({ note: rows[0], attachment: newAtt });
  } catch (err) {
    console.error('Upload note attachment error:', err);
    res.status(500).json({ error: 'Could not upload attachment' });
  }
});

// DELETE /api/wedding/notes/:id/attachments — Remove an attachment by URL
router.delete('/notes/:id/attachments', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const targetUrl = String(req.body?.url || req.query?.url || '').trim();
    if (!targetUrl) return res.status(400).json({ error: 'Attachment URL is required' });

    const { rows: curRows } = await db.query('SELECT * FROM wedding_notes WHERE id = $1', [req.params.id]);
    if (!curRows.length) return res.status(404).json({ error: 'Note not found' });

    const currentAtts = Array.isArray(curRows[0].attachments) ? curRows[0].attachments : [];
    const nextAtts = currentAtts.filter((a) => a.url !== targetUrl);

    const { rows } = await db.query(
      'UPDATE wedding_notes SET attachments = $1::jsonb, updated_by = $2, updated_at = NOW() WHERE id = $3 RETURNING *',
      [JSON.stringify(nextAtts), req.user.id, req.params.id]
    );
    await deleteMedia(targetUrl).catch(() => {});

    res.json({ note: rows[0] });
  } catch (err) {
    console.error('Delete note attachment error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/notes/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_notes WHERE id = $1 RETURNING id, attachments', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Note not found' });
    const atts = Array.isArray(rows[0].attachments) ? rows[0].attachments : [];
    for (const a of atts) {
      if (a?.url) await deleteMedia(a.url).catch(() => {});
    }
    res.json({ message: 'Note deleted' });
  } catch (err) {
    console.error('Delete wedding note error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Separate Wedding Finance Ledger (Isolated from Daily Finance) ──

router.get('/finance', async (req, res) => {
  try {
    const db = getDb();
    const data = await buildWeddingFinanceSummary(db);
    res.json(data);
  } catch (err) {
    console.error('Get wedding finance error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/finance',
  [
    body('type').isIn(['income', 'expense']).withMessage('Type must be income or expense'),
    body('event_phase').optional().isIn(['lamaran', 'wedding']),
    body('category').trim().isLength({ min: 1, max: 80 }).withMessage('Category is required'),
    body('amount').isInt({ min: 1 }).withMessage('Amount must be positive'),
    body('date').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
    body('note').optional().trim().isLength({ max: 300 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const {
        type,
        event_phase = 'wedding',
        category,
        amount,
        date = new Date().toISOString().split('T')[0],
        note = ''
      } = req.body;

      const { rows } = await db.query(
        `INSERT INTO wedding_transactions (user_id, type, event_phase, category, amount, date, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [req.user.id, type, event_phase, category, Number(amount), date, note]
      );
      res.status(201).json({ transaction: { ...rows[0], amount: Number(rows[0].amount) } });
    } catch (err) {
      console.error('Create wedding finance error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.delete('/finance/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_transactions WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Transaction not found' });
    res.json({ message: 'Wedding transaction deleted' });
  } catch (err) {
    console.error('Delete wedding finance error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Customizable Budget Breakdown (Lamaran & Wedding per-item plans) ──

router.get('/budget-items', async (req, res) => {
  try {
    const db = getDb();
    const settings = await ensureSettingsRow(db);
    const [itemsRes, txRes] = await Promise.all([
      db.query('SELECT * FROM wedding_budget_items ORDER BY event_phase ASC, sort_order ASC, id ASC'),
      db.query("SELECT event_phase, LOWER(TRIM(category)) AS cat_key, COALESCE(SUM(amount), 0)::bigint AS spent FROM wedding_transactions WHERE type = 'expense' GROUP BY event_phase, LOWER(TRIM(category))")
    ]);

    const spentByPhaseCat = {};
    for (const row of txRes.rows) {
      spentByPhaseCat[`${row.event_phase}::${row.cat_key}`] = Number(row.spent || 0);
    }

    const items = itemsRes.rows.map((r) => {
      const catKey = `${r.event_phase}::${String(r.category || '').trim().toLowerCase()}`;
      return {
        ...r,
        planned_amount: Number(r.planned_amount || 0),
        category_spent: spentByPhaseCat[catKey] || 0
      };
    });

    const lamaranTotal = items.filter((i) => i.event_phase === 'lamaran').reduce((s, i) => s + i.planned_amount, 0);
    const weddingTotal = items.filter((i) => i.event_phase === 'wedding').reduce((s, i) => s + i.planned_amount, 0);

    res.json({
      items,
      totals: {
        lamaran: lamaranTotal,
        wedding: weddingTotal,
        combined: lamaranTotal + weddingTotal
      },
      modes: {
        lamaran: settings.lamaran_budget_mode || 'manual',
        wedding: settings.wedding_budget_mode || 'manual'
      },
      budgets: {
        lamaran: Number(settings.lamaran_budget || 0),
        wedding: Number(settings.target_budget || 0)
      }
    });
  } catch (err) {
    console.error('Get budget items error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/budget-items/seed-defaults', async (req, res) => {
  try {
    const db = getDb();
    const phase = req.body?.event_phase === 'lamaran' ? 'lamaran' : 'wedding';
    const { rows: existing } = await db.query(
      'SELECT COUNT(*)::int AS count FROM wedding_budget_items WHERE event_phase = $1',
      [phase]
    );
    if (existing[0].count > 0) {
      return res.status(400).json({ error: `Budget breakdown for ${phase} already has items.` });
    }
    const defaults = DEFAULT_BUDGET_ITEMS[phase] || [];
    for (let idx = 0; idx < defaults.length; idx++) {
      const item = defaults[idx];
      await db.query(
        `INSERT INTO wedding_budget_items (event_phase, category, item_name, planned_amount, notes, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [phase, item.category, item.item_name, item.planned_amount, item.notes || '', idx]
      );
    }
    await syncBreakdownBudgetIfAuto(db, phase);
    const { rows } = await db.query(
      'SELECT * FROM wedding_budget_items WHERE event_phase = $1 ORDER BY sort_order ASC, id ASC',
      [phase]
    );
    res.status(201).json({
      items: rows.map((r) => ({ ...r, planned_amount: Number(r.planned_amount || 0) })),
      count: rows.length
    });
  } catch (err) {
    console.error('Seed budget items error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/budget-items',
  [
    body('event_phase').optional().isIn(['lamaran', 'wedding']),
    body('category').optional().trim().isLength({ max: 80 }),
    body('item_name').trim().isLength({ min: 1, max: 140 }).withMessage('Budget item name is required'),
    body('planned_amount').isInt({ min: 0 }).withMessage('Planned amount must be 0 or greater'),
    body('notes').optional().trim().isLength({ max: 300 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const event_phase = req.body.event_phase === 'lamaran' ? 'lamaran' : 'wedding';
      const category = (req.body.category || 'Other').trim();
      const item_name = req.body.item_name.trim();
      const planned_amount = Number(req.body.planned_amount) || 0;
      const notes = (req.body.notes || '').trim();

      const { rows } = await db.query(
        `INSERT INTO wedding_budget_items (event_phase, category, item_name, planned_amount, notes)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [event_phase, category, item_name, planned_amount, notes]
      );
      await syncBreakdownBudgetIfAuto(db, event_phase);
      res.status(201).json({ item: { ...rows[0], planned_amount: Number(rows[0].planned_amount || 0) } });
    } catch (err) {
      console.error('Create budget item error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.put('/budget-items/:id',
  [
    param('id').isInt().toInt(),
    body('event_phase').optional().isIn(['lamaran', 'wedding']),
    body('category').optional().trim().isLength({ max: 80 }),
    body('item_name').optional().trim().isLength({ min: 1, max: 140 }),
    body('planned_amount').optional().isInt({ min: 0 }),
    body('notes').optional().trim().isLength({ max: 300 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const { rows: curRows } = await db.query('SELECT * FROM wedding_budget_items WHERE id = $1', [req.params.id]);
      if (!curRows.length) return res.status(404).json({ error: 'Budget item not found' });
      const cur = curRows[0];

      const nextPhase = req.body.event_phase ?? cur.event_phase;
      const { rows } = await db.query(
        `UPDATE wedding_budget_items
         SET event_phase = $1, category = $2, item_name = $3, planned_amount = $4, notes = $5
         WHERE id = $6 RETURNING *`,
        [
          nextPhase,
          req.body.category ?? cur.category,
          req.body.item_name ?? cur.item_name,
          req.body.planned_amount !== undefined ? Number(req.body.planned_amount) : Number(cur.planned_amount),
          req.body.notes !== undefined ? req.body.notes : cur.notes,
          req.params.id
        ]
      );
      await syncBreakdownBudgetIfAuto(db, cur.event_phase);
      if (nextPhase !== cur.event_phase) {
        await syncBreakdownBudgetIfAuto(db, nextPhase);
      }
      res.json({ item: { ...rows[0], planned_amount: Number(rows[0].planned_amount || 0) } });
    } catch (err) {
      console.error('Update budget item error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.delete('/budget-items/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_budget_items WHERE id = $1 RETURNING id, event_phase', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Budget item not found' });
    await syncBreakdownBudgetIfAuto(db, rows[0].event_phase);
    res.json({ message: 'Budget item deleted' });
  } catch (err) {
    console.error('Delete budget item error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Seserahan / Hantaran Planner (Lamaran & Wedding × Wanita & Pria, Brand, Status Order/Done/Wrapped, Online/Offline Links, Budget vs Realisasi) ──

const VALID_RECIPIENTS = ['bride', 'groom', 'shared'];
const VALID_SESERAHAN_STATUSES = ['planned', 'ordered', 'bought', 'wrapped'];

const CURATED_SESERAHAN_TEMPLATES = {
  bride: [
    // 1. Pakaian
    { section: 'Pakaian', item_name: 'Dress', brand: '', estimated_price: 300000 },
    { section: 'Pakaian', item_name: 'Jilbab / Pashmina', brand: '', estimated_price: 100000 },
    { section: 'Pakaian', item_name: 'Tas & Sepatu / Heels', brand: '', estimated_price: 500000 },
    // 2. Perlengkapan Ibadah
    { section: 'Perlengkapan Ibadah', item_name: "Al-Qur'an", brand: '', estimated_price: 110000 },
    { section: 'Perlengkapan Ibadah', item_name: 'Mukena', brand: '', estimated_price: 250000 },
    { section: 'Perlengkapan Ibadah', item_name: 'Sajadah', brand: '', estimated_price: 100000 },
    { section: 'Perlengkapan Ibadah', item_name: 'Tasbih', brand: '', estimated_price: 25000, purchase_type: 'offline' },
    // 3. Makeup
    { section: 'Makeup', item_name: 'Primer', brand: '', estimated_price: 60000 },
    { section: 'Makeup', item_name: 'Foundation / Cushion', brand: '', estimated_price: 100000 },
    { section: 'Makeup', item_name: 'Loose Powder', brand: '', estimated_price: 130000 },
    { section: 'Makeup', item_name: 'Eyeshadow & Blush', brand: '', estimated_price: 110000 },
    { section: 'Makeup', item_name: 'Eyeliner & Mascara', brand: '', estimated_price: 110000 },
    { section: 'Makeup', item_name: 'Highlighter & Lip Matte', brand: '', estimated_price: 150000 },
    { section: 'Makeup', item_name: 'Setting Spray & Makeup Remover', brand: '', estimated_price: 115000 },
    // 4. Skincare
    { section: 'Skincare', item_name: 'Facial Wash', brand: '', estimated_price: 100000 },
    { section: 'Skincare', item_name: 'Toner', brand: '', estimated_price: 150000 },
    { section: 'Skincare', item_name: 'Moisturizer', brand: '', estimated_price: 110000 },
    { section: 'Skincare', item_name: 'Sunscreen', brand: '', estimated_price: 85000 },
    { section: 'Skincare', item_name: 'Serum', brand: '', estimated_price: 125000 },
    { section: 'Skincare', item_name: 'Day Cream & Night Cream', brand: '', estimated_price: 115000 },
    // 5. Bodycare & Haircare
    { section: 'Bodycare & Haircare', item_name: 'Bodycare Set', brand: '', estimated_price: 185000 },
    { section: 'Bodycare & Haircare', item_name: 'Parfum', brand: '', estimated_price: 100000 },
    { section: 'Bodycare & Haircare', item_name: 'Shampo & Conditioner', brand: '', estimated_price: 130000 },
    { section: 'Bodycare & Haircare', item_name: 'Hair Tonic / Hair Serum', brand: '', estimated_price: 90000 },
    // 6. Pakaian Dalam
    { section: 'Pakaian Dalam', item_name: 'Piyama / Lingerie', brand: '', estimated_price: 140000 },
    { section: 'Pakaian Dalam', item_name: 'Bra & CD Set', brand: '', estimated_price: 270000 }
  ],
  groom: [
    // 1. Pakaian
    { section: 'Pakaian', item_name: 'Kemeja', brand: '', estimated_price: 250000 },
    { section: 'Pakaian', item_name: 'Batik', brand: '', estimated_price: 300000 },
    { section: 'Pakaian', item_name: 'Celana', brand: '', estimated_price: 250000 },
    { section: 'Pakaian', item_name: 'Kaos', brand: '', estimated_price: 150000 },
    // 2. Perlengkapan Ibadah
    { section: 'Perlengkapan Ibadah', item_name: 'Sarung', brand: '', estimated_price: 150000 },
    { section: 'Perlengkapan Ibadah', item_name: 'Baju Koko', brand: '', estimated_price: 220000 },
    { section: 'Perlengkapan Ibadah', item_name: 'Sajadah', brand: '', estimated_price: 100000 },
    { section: 'Perlengkapan Ibadah', item_name: 'Peci', brand: '', estimated_price: 50000 },
    // 3. Skincare, Bodycare, Haircare
    { section: 'Skincare, Bodycare & Haircare', item_name: 'Facial Wash', brand: '', estimated_price: 65000 },
    { section: 'Skincare, Bodycare & Haircare', item_name: 'Sunscreen', brand: '', estimated_price: 75000 },
    { section: 'Skincare, Bodycare & Haircare', item_name: 'Body Wash & Deodorant', brand: '', estimated_price: 85000 },
    { section: 'Skincare, Bodycare & Haircare', item_name: 'Parfum Pria', brand: '', estimated_price: 200000 },
    // 4. Aksesoris
    { section: 'Aksesoris', item_name: 'Tas', brand: '', estimated_price: 350000 },
    { section: 'Aksesoris', item_name: 'Dompet & Ikat Pinggang', brand: '', estimated_price: 250000 },
    { section: 'Aksesoris', item_name: 'Sandal & Sepatu', brand: '', estimated_price: 500000 },
    { section: 'Aksesoris', item_name: 'Jam Tangan', brand: '', estimated_price: 450000 },
    // 5. Hias Box
    { section: 'Hias Box', item_name: 'Box Seserahan & Jasa Hias', brand: '', estimated_price: 500000, purchase_type: 'offline' }
  ]
};

function computeSeserahanPhaseStats(items) {
  const totalItems = items.length;
  const orderedItems = items.filter((i) => i.status === 'ordered').length;
  const checkedItems = items.filter((i) => i.status === 'bought' || i.status === 'wrapped').length;
  const wrappedItems = items.filter((i) => i.status === 'wrapped').length;
  const totalPlanned = items.reduce((s, i) => s + Number(i.estimated_price || 0), 0);
  const totalActual = items.reduce((s, i) => s + Number(i.actual_price || 0), 0);
  // Budget vs Realisasi variance for items that have actual_price > 0 (positive = saved / hemat!)
  const realizedBudget = items
    .filter((i) => Number(i.actual_price || 0) > 0)
    .reduce((s, i) => s + Number(i.estimated_price || 0), 0);
  const variance = realizedBudget - totalActual;
  const remainingNeeded = items.reduce((s, i) => {
    const est = Number(i.estimated_price || 0);
    const act = Number(i.actual_price || 0);
    if (i.status === 'bought' || i.status === 'wrapped') return s;
    return s + Math.max(0, est - act);
  }, 0);
  const progressPct = totalItems > 0 ? Math.round((checkedItems / totalItems) * 100) : 0;
  return {
    totalItems,
    orderedItems,
    checkedItems,
    wrappedItems,
    totalPlanned,
    totalActual,
    variance,
    remainingNeeded,
    progressPct
  };
}

router.get('/seserahan', async (req, res) => {
  try {
    const db = getDb();
    const phaseFilter = ['lamaran', 'wedding'].includes(req.query.phase) ? req.query.phase : null;

    const [itemsRes, sectionsRes] = await Promise.all([
      phaseFilter
        ? db.query('SELECT * FROM wedding_seserahan WHERE event_phase = $1 ORDER BY sort_order ASC, id ASC', [phaseFilter])
        : db.query('SELECT * FROM wedding_seserahan ORDER BY event_phase ASC, recipient ASC, sort_order ASC, id ASC'),
      phaseFilter
        ? db.query('SELECT * FROM wedding_seserahan_sections WHERE event_phase = $1 ORDER BY sort_order ASC, id ASC', [phaseFilter])
        : db.query('SELECT * FROM wedding_seserahan_sections ORDER BY event_phase ASC, recipient ASC, sort_order ASC, id ASC')
    ]);

    const items = itemsRes.rows.map((r) => ({
      ...r,
      event_phase: r.event_phase || 'lamaran',
      recipient: VALID_RECIPIENTS.includes(r.recipient) ? r.recipient : 'bride',
      section: r.section || r.category || 'Seserahan',
      brand: r.brand || '',
      quantity: Number(r.quantity || 1),
      estimated_price: Number(r.estimated_price || 0),
      actual_price: Number(r.actual_price || 0),
      purchase_type: r.purchase_type === 'offline' ? 'offline' : 'online',
      link: r.link || ''
    }));

    const lamaranItems = items.filter((i) => i.event_phase === 'lamaran');
    const weddingItems = items.filter((i) => i.event_phase === 'wedding');

    res.json({
      items,
      sections: sectionsRes.rows.map((s) => ({
        ...s,
        recipient: VALID_RECIPIENTS.includes(s.recipient) ? s.recipient : 'bride'
      })),
      summary: {
        overall: computeSeserahanPhaseStats(items),
        lamaran: computeSeserahanPhaseStats(lamaranItems),
        wedding: computeSeserahanPhaseStats(weddingItems),
        byPhaseRecipient: {
          lamaran: {
            bride: computeSeserahanPhaseStats(lamaranItems.filter((i) => i.recipient === 'bride')),
            groom: computeSeserahanPhaseStats(lamaranItems.filter((i) => i.recipient === 'groom'))
          },
          wedding: {
            bride: computeSeserahanPhaseStats(weddingItems.filter((i) => i.recipient === 'bride')),
            groom: computeSeserahanPhaseStats(weddingItems.filter((i) => i.recipient === 'groom'))
          }
        }
      }
    });
  } catch (err) {
    console.error('Get seserahan error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/seserahan/sections',
  [
    body('event_phase').isIn(['lamaran', 'wedding']).withMessage('Phase must be lamaran or wedding'),
    body('recipient').optional().isIn(VALID_RECIPIENTS),
    body('name').trim().isLength({ min: 1, max: 80 }).withMessage('Section name is required')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const { event_phase, name } = req.body;
      const recipient = VALID_RECIPIENTS.includes(req.body.recipient) ? req.body.recipient : 'bride';
      const { rows } = await db.query(
        `INSERT INTO wedding_seserahan_sections (event_phase, recipient, name)
         VALUES ($1, $2, $3)
         ON CONFLICT (event_phase, recipient, name) DO UPDATE SET name = EXCLUDED.name
         RETURNING *`,
        [event_phase, recipient, name.trim()]
      );
      res.status(201).json({ section: rows[0] });
    } catch (err) {
      console.error('Create seserahan section error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.delete('/seserahan/sections/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_seserahan_sections WHERE id = $1 RETURNING *', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Section not found' });
    res.json({ message: 'Section removed' });
  } catch (err) {
    console.error('Delete seserahan section error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Complete Wanita / Pria Seserahan template loader (inspired by Indonesian Seserahan checklist)
router.post('/seserahan/seed-template', async (req, res) => {
  try {
    const db = getDb();
    const phase = req.body?.event_phase === 'wedding' ? 'wedding' : 'lamaran';
    const recipient = req.body?.recipient === 'groom' ? 'groom' : 'bride';
    const template = CURATED_SESERAHAN_TEMPLATES[recipient] || [];

    const { rows: existing } = await db.query(
      'SELECT COUNT(*)::int AS count FROM wedding_seserahan WHERE event_phase = $1 AND recipient = $2',
      [phase, recipient]
    );
    if (existing[0].count > 0) {
      return res.status(400).json({
        error: `Template already loaded or items exist for ${phase} (${recipient === 'groom' ? 'Pria' : 'Wanita'}).`
      });
    }

    const seenSections = new Set();
    let secOrder = 0;
    for (let idx = 0; idx < template.length; idx++) {
      const item = template[idx];
      if (!seenSections.has(item.section)) {
        seenSections.add(item.section);
        await db.query(
          `INSERT INTO wedding_seserahan_sections (event_phase, recipient, name, sort_order)
           VALUES ($1, $2, $3, $4) ON CONFLICT (event_phase, recipient, name) DO NOTHING`,
          [phase, recipient, item.section, secOrder++]
        );
      }
      await db.query(
        `INSERT INTO wedding_seserahan (event_phase, recipient, section, item_name, category, brand, estimated_price, purchase_type, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          phase,
          recipient,
          item.section,
          item.item_name,
          item.section,
          item.brand || '',
          Number(item.estimated_price || 0),
          item.purchase_type === 'offline' ? 'offline' : 'online',
          idx
        ]
      );
    }

    const { rows } = await db.query(
      'SELECT * FROM wedding_seserahan WHERE event_phase = $1 AND recipient = $2 ORDER BY sort_order ASC, id ASC',
      [phase, recipient]
    );
    res.status(201).json({ items: rows, count: rows.length });
  } catch (err) {
    console.error('Seed seserahan template error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/seserahan/seed-defaults', async (req, res) => {
  try {
    const db = getDb();
    const phase = req.body?.event_phase === 'wedding' ? 'wedding' : 'lamaran';
    const recipient = VALID_RECIPIENTS.includes(req.body?.recipient) ? req.body.recipient : 'bride';
    const { rows: existing } = await db.query(
      'SELECT COUNT(*)::int AS count FROM wedding_seserahan WHERE event_phase = $1',
      [phase]
    );
    if (existing[0].count > 0) {
      return res.status(400).json({ error: `Seserahan list for ${phase} already has items.` });
    }
    const defaults = phase === 'wedding' ? DEFAULT_WEDDING_SESERAHAN_ITEMS : DEFAULT_SESERAHAN_ITEMS;
    for (let idx = 0; idx < defaults.length; idx++) {
      const item = defaults[idx];
      await db.query(
        `INSERT INTO wedding_seserahan_sections (event_phase, recipient, name, sort_order)
         VALUES ($1, $2, $3, $4) ON CONFLICT (event_phase, recipient, name) DO NOTHING`,
        [phase, recipient, item.section, idx]
      );
      await db.query(
        `INSERT INTO wedding_seserahan (event_phase, recipient, section, item_name, category, estimated_price, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [phase, recipient, item.section, item.item_name, item.category, item.estimated_price, idx]
      );
    }
    const { rows } = await db.query(
      'SELECT * FROM wedding_seserahan WHERE event_phase = $1 ORDER BY sort_order ASC, id ASC',
      [phase]
    );
    res.status(201).json({ items: rows, count: rows.length });
  } catch (err) {
    console.error('Seed seserahan error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/seserahan',
  [
    body('item_name').trim().isLength({ min: 1, max: 140 }).withMessage('Item name is required'),
    body('event_phase').optional().isIn(['lamaran', 'wedding']),
    body('recipient').optional().isIn(VALID_RECIPIENTS),
    body('section').optional().trim().isLength({ min: 1, max: 80 }),
    body('category').optional().trim().isLength({ max: 80 }),
    body('brand').optional().trim().isLength({ max: 80 }),
    body('quantity').optional().isInt({ min: 1, max: 999 }),
    body('estimated_price').optional().isInt({ min: 0 }),
    body('actual_price').optional().isInt({ min: 0 }),
    body('status').optional().isIn(VALID_SESERAHAN_STATUSES),
    body('purchase_type').optional().isIn(['online', 'offline']),
    body('link').optional().trim().isLength({ max: 500 }),
    body('notes').optional().trim().isLength({ max: 500 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const event_phase = req.body.event_phase === 'wedding' ? 'wedding' : 'lamaran';
      const recipient = VALID_RECIPIENTS.includes(req.body.recipient) ? req.body.recipient : 'bride';
      const section = (req.body.section || req.body.category || 'Seserahan').trim();
      const category = (req.body.category || section).trim();
      const brand = (req.body.brand || '').trim();
      const quantity = Math.max(1, parseInt(req.body.quantity || '1', 10) || 1);
      const estimated_price = Number(req.body.estimated_price) || 0;
      const actual_price = Number(req.body.actual_price) || 0;
      const status = VALID_SESERAHAN_STATUSES.includes(req.body.status) ? req.body.status : 'planned';
      const purchase_type = req.body.purchase_type === 'offline' ? 'offline' : 'online';
      const notes = (req.body.notes || '').trim();
      const cleanLink = purchase_type === 'offline' ? '' : sanitizeEcommerceUrl(req.body.link);
      if (cleanLink === null) {
        return res.status(400).json({ error: 'Please enter a valid e-commerce URL (starting with https:// or http://)' });
      }

      // Ensure section exists in wedding_seserahan_sections
      await db.query(
        `INSERT INTO wedding_seserahan_sections (event_phase, recipient, name)
         VALUES ($1, $2, $3) ON CONFLICT (event_phase, recipient, name) DO NOTHING`,
        [event_phase, recipient, section]
      );

      const { rows } = await db.query(
        `INSERT INTO wedding_seserahan (event_phase, recipient, section, item_name, category, brand, quantity, estimated_price, actual_price, status, purchase_type, link, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
        [event_phase, recipient, section, req.body.item_name.trim(), category, brand, quantity, estimated_price, actual_price, status, purchase_type, cleanLink, notes]
      );
      res.status(201).json({
        item: {
          ...rows[0],
          estimated_price: Number(rows[0].estimated_price || 0),
          actual_price: Number(rows[0].actual_price || 0),
          quantity: Number(rows[0].quantity || 1)
        }
      });
    } catch (err) {
      console.error('Create seserahan error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.put('/seserahan/:id',
  [
    param('id').isInt().toInt(),
    body('event_phase').optional().isIn(['lamaran', 'wedding']),
    body('recipient').optional().isIn(VALID_RECIPIENTS),
    body('section').optional().trim().isLength({ min: 1, max: 80 }),
    body('item_name').optional().trim().isLength({ min: 1, max: 140 }),
    body('brand').optional().trim().isLength({ max: 80 }),
    body('quantity').optional().isInt({ min: 1, max: 999 }),
    body('status').optional().isIn(VALID_SESERAHAN_STATUSES),
    body('purchase_type').optional().isIn(['online', 'offline']),
    body('estimated_price').optional().isInt({ min: 0 }),
    body('actual_price').optional().isInt({ min: 0 }),
    body('link').optional().trim().isLength({ max: 500 }),
    body('notes').optional().trim().isLength({ max: 500 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const { rows: curRows } = await db.query('SELECT * FROM wedding_seserahan WHERE id = $1', [req.params.id]);
      if (!curRows.length) return res.status(404).json({ error: 'Item not found' });
      const cur = curRows[0];

      const nextPurchaseType = req.body.purchase_type ?? cur.purchase_type ?? 'online';
      let nextLink = cur.link || '';
      if (nextPurchaseType === 'offline') {
        nextLink = '';
      } else if (req.body.link !== undefined) {
        const clean = sanitizeEcommerceUrl(req.body.link);
        if (clean === null) {
          return res.status(400).json({ error: 'Please enter a valid e-commerce URL (starting with https:// or http://)' });
        }
        nextLink = clean;
      }

      const nextPhase = req.body.event_phase ?? cur.event_phase ?? 'lamaran';
      const nextRecipient = VALID_RECIPIENTS.includes(req.body.recipient)
        ? req.body.recipient
        : (VALID_RECIPIENTS.includes(cur.recipient) ? cur.recipient : 'bride');
      const nextSection = req.body.section ?? req.body.category ?? cur.section ?? cur.category ?? 'Seserahan';

      await db.query(
        `INSERT INTO wedding_seserahan_sections (event_phase, recipient, name)
         VALUES ($1, $2, $3) ON CONFLICT (event_phase, recipient, name) DO NOTHING`,
        [nextPhase, nextRecipient, nextSection]
      );

      const { rows } = await db.query(
        `UPDATE wedding_seserahan
         SET event_phase = $1, recipient = $2, section = $3, item_name = $4, category = $5, brand = $6,
             quantity = $7, estimated_price = $8, actual_price = $9, status = $10, purchase_type = $11,
             link = $12, notes = $13
         WHERE id = $14 RETURNING *`,
        [
          nextPhase,
          nextRecipient,
          nextSection,
          req.body.item_name ?? cur.item_name,
          req.body.category ?? nextSection,
          req.body.brand !== undefined ? req.body.brand.trim() : (cur.brand || ''),
          req.body.quantity !== undefined ? Number(req.body.quantity) : Number(cur.quantity || 1),
          req.body.estimated_price !== undefined ? Number(req.body.estimated_price) : Number(cur.estimated_price),
          req.body.actual_price !== undefined ? Number(req.body.actual_price) : Number(cur.actual_price),
          req.body.status ?? cur.status,
          nextPurchaseType,
          nextLink,
          req.body.notes !== undefined ? req.body.notes : cur.notes,
          req.params.id
        ]
      );
      res.json({
        item: {
          ...rows[0],
          estimated_price: Number(rows[0].estimated_price || 0),
          actual_price: Number(rows[0].actual_price || 0),
          quantity: Number(rows[0].quantity || 1)
        }
      });
    } catch (err) {
      console.error('Update seserahan error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.delete('/seserahan/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_seserahan WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Item not found' });
    res.json({ message: 'Item deleted' });
  } catch (err) {
    console.error('Delete seserahan error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
