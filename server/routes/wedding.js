/**
 * Wedding Hub Routes — "Road to Marriage" planning module
 * Integrates with existing finance_goals, users.split_ratio_percent,
 * activity_logs, and push notifications.
 */

const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const multer = require('multer');
const { body, param, validationResult } = require('express-validator');
const { getDb } = require('../db/connection');
const { authenticateToken } = require('../middleware/auth');
const { sendPushToPartner, sendPushToUser } = require('../services/pushService');
const { saveMedia, deleteMedia } = require('../services/storage');
const { moveToTrash } = require('../services/trashService');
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
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']);
const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif']);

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

const imageOnlyUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = require('path').extname(file.originalname || '').toLowerCase();
    if (ALLOWED_IMAGE_MIMES.has(file.mimetype) && (!ext || ALLOWED_IMAGE_EXTS.has(ext))) {
      return cb(null, true);
    }
    return cb(new Error('Only image files (JPG, PNG, WEBP, GIF, HEIC) are allowed.'));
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

    const [tasksRes, vendorsRes, guestsRes, invSumRes, seserahanRes, docsRes, coupleEvRes, weddingFin] = await Promise.all([
      db.query('SELECT * FROM wedding_tasks ORDER BY due_date ASC NULLS LAST, id ASC'),
      db.query('SELECT * FROM wedding_vendors ORDER BY due_date ASC NULLS LAST, id ASC'),
      db.query('SELECT * FROM wedding_guests'),
      db.query('SELECT COALESCE(SUM(current_value), 0) AS total FROM investments WHERE include_in_wedding = TRUE'),
      db.query('SELECT * FROM wedding_seserahan'),
      db.query('SELECT * FROM wedding_documents ORDER BY id ASC'),
      db.query('SELECT * FROM couple_events ORDER BY event_date ASC'),
      buildWeddingFinanceSummary(db)
    ]);

    const tasks = tasksRes.rows;
    const vendors = vendorsRes.rows;
    const guests = guestsRes.rows;
    const investmentSaved = Number(invSumRes.rows[0]?.total || 0);
    const seserahan = seserahanRes.rows;
    const documents = docsRes.rows;
    const coupleEvents = coupleEvRes.rows;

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

    const toIso = (d) => d.toISOString().split('T')[0];
    const todayIso = toIso(today);
    const in14Days = new Date(today.getTime() + 14 * 86400000);
    const in14Iso = toIso(in14Days);
    const in7Days = new Date(today.getTime() + 7 * 86400000);
    const in7Iso = toIso(in7Days);

    const readyDocs = documents.filter((d) => d.status === 'ready').length;
    const documentsSummary = {
      total: documents.length,
      ready: readyDocs,
      needed: documents.filter((d) => d.status === 'needed').length,
      progressPct: documents.length > 0 ? Math.round((readyDocs / documents.length) * 100) : 0
    };

    const focusItems = [];
    // 1. Overdue or upcoming (<=14d) vendor payments
    for (const v of bookedVendors) {
      const left = Number(v.total_price || 0) - Number(v.paid_amount || 0);
      if (left > 0 && v.due_date && v.due_date <= in14Iso) {
        const overdue = v.due_date < todayIso;
        focusItems.push({
          id: `vendor-${v.id}`,
          kind: 'vendor',
          urgency: overdue ? 1 : 2,
          overdue,
          due_date: v.due_date,
          title: v.name,
          subtitle: `Rp ${left.toLocaleString('id-ID')}`,
          targetTab: 'prep',
          targetSub: 'vendors'
        });
      }
    }
    // 2. Overdue or upcoming (<=14d) incomplete tasks
    for (const t of tasks) {
      if (!t.is_completed && t.due_date && t.due_date <= in14Iso) {
        const overdue = t.due_date < todayIso;
        focusItems.push({
          id: `task-${t.id}`,
          kind: 'task',
          urgency: overdue ? 1 : 3,
          overdue,
          due_date: t.due_date,
          title: t.title,
          subtitle: t.assigned_to || 'together',
          targetTab: 'prep',
          targetSub: 'checklist'
        });
      }
    }
    // 3. Upcoming (<=7d) calendar / couple events
    for (const ev of coupleEvents) {
      if (ev.event_date && ev.event_date >= todayIso && ev.event_date <= in7Iso) {
        focusItems.push({
          id: `event-${ev.id}`,
          kind: 'calendar',
          urgency: 3,
          overdue: false,
          due_date: ev.event_date,
          title: ev.title,
          subtitle: ev.category || 'moment',
          targetTab: 'calendar',
          targetSub: 'calendar'
        });
      }
    }
    // 4. Urgent/due documents or missing KUA docs
    for (const d of documents) {
      if (d.status !== 'ready' && d.due_date && d.due_date <= in14Iso) {
        const overdue = d.due_date < todayIso;
        focusItems.push({
          id: `doc-${d.id}`,
          kind: 'document',
          urgency: overdue ? 2 : 4,
          overdue,
          due_date: d.due_date,
          title: d.title,
          subtitle: d.category,
          targetTab: 'prep',
          targetSub: 'docs'
        });
      }
    }
    const focusThisWeek = focusItems
      .sort((a, b) => a.urgency - b.urgency || String(a.due_date || '').localeCompare(String(b.due_date || '')))
      .slice(0, 6);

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
      documentsSummary,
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
      focusThisWeek,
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
    body('notes').optional().trim().isLength({ max: 1000 }),
    body('wo_share_enabled').optional().isBoolean(),
    body('regenerate_wo_token').optional().isBoolean()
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
      const wo_share_enabled = req.body.wo_share_enabled !== undefined
        ? Boolean(req.body.wo_share_enabled)
        : Boolean(existing.wo_share_enabled);
      let wo_share_token = existing.wo_share_token || null;
      if ((wo_share_enabled && !wo_share_token) || req.body.regenerate_wo_token) {
        wo_share_token = crypto.randomBytes(16).toString('base64url');
      }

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
             linked_goal_id = $8, catering_cost_per_pax = $9, notes = $10,
             wo_share_enabled = $11, wo_share_token = $12, updated_at = NOW()
         WHERE id = $13
         RETURNING *`,
        [
          title, wedding_date, engagement_date, target_budget,
          lamaran_budget, lamaran_budget_mode, wedding_budget_mode,
          linked_goal_id, catering_cost_per_pax, notes,
          wo_share_enabled, wo_share_token, existing.id
        ]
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
        url: '/wedding',
        category: 'wedding'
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
    const { rows } = await db.query('DELETE FROM wedding_tasks WHERE id = $1 RETURNING *', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Task not found' });
    const row = rows[0];
    await moveToTrash(db, {
      entityType: 'task',
      entityId: row.id,
      label: `${row.title} (${row.stage})`,
      payload: row,
      deletedBy: req.user.id
    });
    res.json({ message: 'Task moved to Trash (recoverable for 7 days)' });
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
    body('event_phase').optional().isIn(['lamaran', 'wedding']),
    body('status').optional().isIn(VALID_VENDOR_STATUSES),
    body('total_price').optional().isInt({ min: 0 }),
    body('paid_amount').optional().isInt({ min: 0 }),
    body('pax_included').optional().isInt({ min: 0, max: 10000 }),
    body('rating').optional().isInt({ min: 0, max: 5 }),
    body('due_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/),
    body('contact_info').optional().trim().isLength({ max: 120 }),
    body('link').optional().trim().isLength({ max: 255 }),
    body('pros').optional().trim().isLength({ max: 500 }),
    body('cons').optional().trim().isLength({ max: 500 }),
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
        name, category = 'Other', event_phase = 'wedding', status = 'shortlist',
        total_price = 0, paid_amount = 0, pax_included = 0, rating = 0,
        due_date = null, contact_info = '', link = '', pros = '', cons = '', notes = ''
      } = req.body;

      let computedStatus = status;
      if (Number(total_price) > 0 && Number(paid_amount) >= Number(total_price)) {
        computedStatus = 'paid_off';
      } else if (Number(paid_amount) > 0 && status === 'shortlist') {
        computedStatus = 'dp_paid';
      }

      const { rows } = await db.query(
        `INSERT INTO wedding_vendors (name, category, event_phase, status, total_price, paid_amount, pax_included, rating, due_date, contact_info, link, pros, cons, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *`,
        [
          name, category, event_phase === 'lamaran' ? 'lamaran' : 'wedding', computedStatus,
          Number(total_price), Number(paid_amount), Number(pax_included) || 0, Math.min(5, Math.max(0, Number(rating) || 0)),
          due_date || null, contact_info, link, pros, cons, notes
        ]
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
    body('event_phase').optional().isIn(['lamaran', 'wedding']),
    body('status').optional().isIn(VALID_VENDOR_STATUSES),
    body('total_price').optional().isInt({ min: 0 }),
    body('paid_amount').optional().isInt({ min: 0 }),
    body('pax_included').optional().isInt({ min: 0, max: 10000 }),
    body('rating').optional().isInt({ min: 0, max: 5 }),
    body('due_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/),
    body('contact_info').optional().trim().isLength({ max: 120 }),
    body('link').optional().trim().isLength({ max: 255 }),
    body('pros').optional().trim().isLength({ max: 500 }),
    body('cons').optional().trim().isLength({ max: 500 }),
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
      const nextDueDate = req.body.due_date !== undefined ? (req.body.due_date || null) : cur.due_date;
      const resetReminders = nextDueDate !== cur.due_date;

      const { rows } = await db.query(
        `UPDATE wedding_vendors
         SET name = $1, category = $2, event_phase = $3, status = $4, total_price = $5, paid_amount = $6,
             pax_included = $7, rating = $8, due_date = $9, contact_info = $10, link = $11, pros = $12, cons = $13, notes = $14,
             reminder_sent_7d = $15, reminder_sent_1d = $16
         WHERE id = $17 RETURNING *`,
        [
          req.body.name ?? cur.name,
          req.body.category ?? cur.category,
          req.body.event_phase ?? cur.event_phase ?? 'wedding',
          status,
          total_price,
          paid_amount,
          req.body.pax_included !== undefined ? Number(req.body.pax_included) : Number(cur.pax_included || 0),
          req.body.rating !== undefined ? Math.min(5, Math.max(0, Number(req.body.rating))) : Number(cur.rating || 0),
          nextDueDate,
          req.body.contact_info ?? cur.contact_info,
          req.body.link ?? cur.link,
          req.body.pros !== undefined ? req.body.pros : (cur.pros || ''),
          req.body.cons !== undefined ? req.body.cons : (cur.cons || ''),
          req.body.notes ?? cur.notes,
          resetReminders ? false : Boolean(cur.reminder_sent_7d),
          resetReminders ? false : Boolean(cur.reminder_sent_1d),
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

async function checkAndSendVendorPaymentReminders(db) {
  const { rows: vendors } = await db.query(`
    SELECT * FROM wedding_vendors
    WHERE status IN ('booked', 'dp_paid')
      AND due_date IS NOT NULL
      AND paid_amount < total_price
  `);
  const { rows: users } = await db.query('SELECT id FROM users');
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const triggered = [];
  for (const v of vendors) {
    const due = new Date(`${v.due_date}T00:00:00`);
    if (Number.isNaN(due.getTime())) continue;
    const daysLeft = Math.ceil((due.getTime() - today.getTime()) / 86400000);
    const remaining = Math.max(0, Number(v.total_price || 0) - Number(v.paid_amount || 0));

    let kind = null;
    if (daysLeft <= 1 && daysLeft >= 0 && !v.reminder_sent_1d) {
      kind = '1d';
    } else if (daysLeft <= 7 && daysLeft > 1 && !v.reminder_sent_7d) {
      kind = '7d';
    }

    if (!kind) continue;

    const whenLabel = daysLeft === 0 ? 'TODAY' : daysLeft === 1 ? 'tomorrow' : `in ${daysLeft} days`;
    const bodyText = `${v.name} (${v.category}) payment due ${whenLabel} (${v.due_date}) — Rp ${remaining.toLocaleString('id-ID')} remaining.`;

    if (process.env.NODE_ENV !== 'test') {
      for (const u of users) {
        await sendPushToUser(u.id, {
          title: 'Vendor Payment Reminder 💳',
          body: bodyText,
          url: '/wedding',
          category: 'reminders',
          tag: `vendor-due-${v.id}-${kind}`
        }).catch(() => {});
      }
    }

    await db.query(
      kind === '1d'
        ? 'UPDATE wedding_vendors SET reminder_sent_1d = TRUE WHERE id = $1'
        : 'UPDATE wedding_vendors SET reminder_sent_7d = TRUE WHERE id = $1',
      [v.id]
    );
    triggered.push({ vendor_id: v.id, name: v.name, daysLeft, kind, remaining });
  }

  return { checked: vendors.length, triggeredCount: triggered.length, triggered };
}

router.post('/vendors/check-reminders', async (req, res) => {
  try {
    const db = getDb();
    const result = await checkAndSendVendorPaymentReminders(db);
    res.json(result);
  } catch (err) {
    console.error('Vendor reminder check error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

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
    const { rows } = await db.query('DELETE FROM wedding_vendors WHERE id = $1 RETURNING *', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Vendor not found' });
    const row = rows[0];
    await moveToTrash(db, {
      entityType: 'vendor',
      entityId: row.id,
      label: `${row.name} (${row.category || 'Vendor'})`,
      payload: row,
      deletedBy: req.user.id
    });
    res.json({ message: 'Vendor moved to Trash (recoverable for 7 days)' });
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
    body('notes').optional().trim().isLength({ max: 300 }),
    body('table_name').optional().trim().isLength({ max: 60 }),
    body('souvenir_count').optional().isInt({ min: 0, max: 50 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { name, side = 'mutual', pax = 1, invitation_status = 'planned', notes = '', table_name = '', souvenir_count = 0 } = req.body;
      const { rows } = await db.query(
        'INSERT INTO wedding_guests (name, side, pax, invitation_status, notes, table_name, souvenir_count) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
        [name, side, Number(pax), invitation_status, notes, String(table_name || '').trim(), Number(souvenir_count) || 0]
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
    body('notes').optional().trim().isLength({ max: 300 }),
    body('rsvp_note').optional().trim().isLength({ max: 300 }),
    body('table_name').optional().trim().isLength({ max: 60 }),
    body('souvenir_count').optional().isInt({ min: 0, max: 50 }),
    body('gift_type').optional().isIn(['none', 'cash', 'transfer', 'item']),
    body('gift_amount').optional().isInt({ min: 0 }),
    body('gift_note').optional().trim().isLength({ max: 300 })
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
         SET name = $1, side = $2, pax = $3, invitation_status = $4, notes = $5,
             rsvp_note = $6, table_name = $7, souvenir_count = $8,
             gift_type = $9, gift_amount = $10, gift_note = $11
         WHERE id = $12 RETURNING *`,
        [
          req.body.name ?? cur.name,
          req.body.side ?? cur.side,
          req.body.pax !== undefined ? Number(req.body.pax) : cur.pax,
          req.body.invitation_status ?? cur.invitation_status,
          req.body.notes ?? cur.notes,
          req.body.rsvp_note !== undefined ? req.body.rsvp_note : (cur.rsvp_note || ''),
          req.body.table_name !== undefined ? String(req.body.table_name || '').trim() : (cur.table_name || ''),
          req.body.souvenir_count !== undefined ? Number(req.body.souvenir_count) : Number(cur.souvenir_count || 0),
          req.body.gift_type !== undefined ? req.body.gift_type : (cur.gift_type || 'none'),
          req.body.gift_amount !== undefined ? Number(req.body.gift_amount) : Number(cur.gift_amount || 0),
          req.body.gift_note !== undefined ? req.body.gift_note : (cur.gift_note || ''),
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
    const { rows } = await db.query('DELETE FROM wedding_guests WHERE id = $1 RETURNING *', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Guest not found' });
    const row = rows[0];
    await moveToTrash(db, {
      entityType: 'guest',
      entityId: row.id,
      label: `${row.name} (${row.pax || 1} pax)`,
      payload: row,
      deletedBy: req.user.id
    });
    res.json({ message: 'Guest moved to Trash (recoverable for 7 days)' });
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

// POST /api/wedding/notes/:id/sync-all-actions — 1-Tap convert ALL unsynced Action Items to Checklist tasks
router.post('/notes/:id/sync-all-actions', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT * FROM wedding_notes WHERE id = $1', [req.params.id]);
    if (!curRows.length) return res.status(404).json({ error: 'Note not found' });
    const note = curRows[0];

    const items = Array.isArray(note.action_items) ? [...note.action_items] : [];
    const stage = note.event_phase === 'lamaran' ? 'lamaran' : '6-3m';
    const createdTasks = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item || !item.text || item.synced_task_id) continue;
      const { rows: taskRows } = await db.query(
        `INSERT INTO wedding_tasks (title, stage, category, assigned_to, due_date, notes)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          String(item.text).slice(0, 140),
          stage,
          note.category === 'Vendor' ? 'Vendor' : note.category === 'Family' ? 'Family' : 'Other',
          item.assigned_to || 'together',
          item.due_date || null,
          `From meeting: ${note.topic}`
        ]
      );
      items[i] = { ...item, synced_task_id: taskRows[0].id };
      createdTasks.push(taskRows[0]);
    }

    if (createdTasks.length === 0) {
      return res.json({ note, syncedCount: 0, tasks: [] });
    }

    const { rows: updatedNotes } = await db.query(
      'UPDATE wedding_notes SET action_items = $1::jsonb, updated_by = $2, updated_at = NOW() WHERE id = $3 RETURNING *',
      [JSON.stringify(items), req.user.id, note.id]
    );

    res.status(201).json({ note: updatedNotes[0], syncedCount: createdTasks.length, tasks: createdTasks });
  } catch (err) {
    console.error('Sync all meeting actions error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/wedding/notes/:id/to-calendar — 1-Tap save meeting summary/decisions into Shared Couple Calendar
router.post('/notes/:id/to-calendar', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT * FROM wedding_notes WHERE id = $1', [req.params.id]);
    if (!curRows.length) return res.status(404).json({ error: 'Note not found' });
    const note = curRows[0];

    const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.event_date || ''))
      ? String(req.body.event_date)
      : (/^\d{4}-\d{2}-\d{2}$/.test(String(note.meeting_date || '')) ? note.meeting_date : new Date().toISOString().split('T')[0]);

    const parts = [];
    if (note.location) parts.push(`Lokasi: ${note.location}`);
    if (note.attendees) parts.push(`Peserta: ${note.attendees}`);
    if (note.decisions && note.decisions.trim()) parts.push(`Keputusan:\n${note.decisions.trim()}`);
    if (note.content && note.content.trim()) parts.push(note.content.trim());
    const content = parts.join('\n\n').slice(0, 1200);

    const { rows } = await db.query(
      `INSERT INTO couple_events (title, event_date, category, content, is_pinned, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        String(req.body?.title || note.topic || 'Hasil Rapat').slice(0, 140),
        eventDate,
        req.body?.category && ['moment', 'reminder', 'reflection', 'appreciation', 'promise'].includes(req.body.category)
          ? req.body.category
          : 'promise',
        content,
        Boolean(req.body?.is_pinned),
        req.user.id
      ]
    );

    res.status(201).json({ event: rows[0] });
  } catch (err) {
    console.error('Convert meeting to calendar error:', err);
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
    const { rows } = await db.query('DELETE FROM wedding_notes WHERE id = $1 RETURNING *', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Note not found' });
    const row = rows[0];
    const atts = Array.isArray(row.attachments) ? row.attachments : [];
    const mediaPaths = atts.map((a) => a?.url).filter(Boolean);
    await moveToTrash(db, {
      entityType: 'note',
      entityId: row.id,
      label: row.topic || `Note #${row.id}`,
      payload: row,
      deletedBy: req.user.id,
      mediaPaths
    });
    res.json({ message: 'Note moved to Trash (recoverable for 7 days)' });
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
    const { rows } = await db.query('DELETE FROM wedding_transactions WHERE id = $1 RETURNING *', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Transaction not found' });
    const row = rows[0];
    const amt = Number(row.amount || 0).toLocaleString('id-ID');
    await moveToTrash(db, {
      entityType: 'wedding_tx',
      entityId: row.id,
      label: `${row.type === 'income' ? '+' : '-'}Rp ${amt} (${row.category})`,
      payload: row,
      deletedBy: req.user.id
    });
    res.json({ message: 'Wedding transaction moved to Trash (recoverable for 7 days)' });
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

// 1-Tap Record Seserahan Item as Expense in Wedding Cashflow Ledger
router.post('/seserahan/:id/sync-expense', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT * FROM wedding_seserahan WHERE id = $1', [req.params.id]);
    if (!curRows.length) return res.status(404).json({ error: 'Item not found' });
    const item = curRows[0];

    if (item.synced_tx_id) {
      const { rows: txCheck } = await db.query('SELECT id FROM wedding_transactions WHERE id = $1', [item.synced_tx_id]);
      if (txCheck.length > 0) {
        return res.json({ item, alreadySynced: true, txId: item.synced_tx_id });
      }
    }

    const reqAmt = req.body?.amount !== undefined ? parseInt(req.body.amount, 10) : 0;
    const amount = reqAmt > 0 ? reqAmt : (Number(item.actual_price || 0) > 0 ? Number(item.actual_price) : Number(item.estimated_price || 0));
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Enter a valid Realisasi or Budget price (> 0) before syncing to Wedding Ledger.' });
    }

    const today = new Date().toISOString().split('T')[0];
    const phase = item.event_phase === 'wedding' ? 'wedding' : 'lamaran';
    const recLabel = item.recipient === 'groom' ? 'Pria' : 'Wanita';
    const noteText = `Seserahan ${recLabel} · ${item.section || item.category}: ${item.item_name}${item.brand ? ` (${item.brand})` : ''}`.slice(0, 290);

    const { rows: txRows } = await db.query(
      `INSERT INTO wedding_transactions (user_id, type, event_phase, category, amount, date, note)
       VALUES ($1, 'expense', $2, 'Seserahan & Mahar', $3, $4, $5) RETURNING *`,
      [req.user.id, phase, amount, today, noteText]
    );
    const tx = txRows[0];

    const nextActual = Number(item.actual_price || 0) > 0 ? Number(item.actual_price) : amount;
    const nextStatus = item.status === 'planned' ? 'bought' : item.status;

    const { rows: updatedRows } = await db.query(
      `UPDATE wedding_seserahan
       SET synced_tx_id = $1, actual_price = $2, status = $3
       WHERE id = $4 RETURNING *`,
      [tx.id, nextActual, nextStatus, item.id]
    );

    res.status(201).json({
      item: {
        ...updatedRows[0],
        estimated_price: Number(updatedRows[0].estimated_price || 0),
        actual_price: Number(updatedRows[0].actual_price || 0)
      },
      transaction: { ...tx, amount: Number(tx.amount || 0) }
    });
  } catch (err) {
    console.error('Sync seserahan expense error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Upload product photo thumbnail on a Seserahan item
router.post('/seserahan/:id/photo', [param('id').isInt().toInt()], imageOnlyUpload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Please select an image file' });
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT * FROM wedding_seserahan WHERE id = $1', [req.params.id]);
    if (!curRows.length) return res.status(404).json({ error: 'Item not found' });
    const cur = curRows[0];

    const relPath = await saveMedia('wedding', req.file.originalname, req.file.buffer);
    if (cur.photo_url) {
      await deleteMedia(cur.photo_url).catch(() => {});
    }

    const { rows } = await db.query(
      'UPDATE wedding_seserahan SET photo_url = $1 WHERE id = $2 RETURNING *',
      [relPath, req.params.id]
    );
    res.status(201).json({
      item: {
        ...rows[0],
        estimated_price: Number(rows[0].estimated_price || 0),
        actual_price: Number(rows[0].actual_price || 0)
      }
    });
  } catch (err) {
    console.error('Upload seserahan photo error:', err);
    res.status(500).json({ error: 'Could not upload photo' });
  }
});

router.delete('/seserahan/:id/photo', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT photo_url FROM wedding_seserahan WHERE id = $1', [req.params.id]);
    if (!curRows.length) return res.status(404).json({ error: 'Item not found' });
    if (curRows[0].photo_url) {
      await deleteMedia(curRows[0].photo_url).catch(() => {});
    }
    const { rows } = await db.query("UPDATE wedding_seserahan SET photo_url = '' WHERE id = $1 RETURNING *", [req.params.id]);
    res.json({ item: rows[0] });
  } catch (err) {
    console.error('Delete seserahan photo error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/seserahan/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_seserahan WHERE id = $1 RETURNING *', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Item not found' });
    const row = rows[0];
    await moveToTrash(db, {
      entityType: 'seserahan',
      entityId: row.id,
      label: `${row.item_name} (${row.section || row.event_phase})`,
      payload: row,
      deletedBy: req.user.id,
      mediaPaths: row.photo_url ? [row.photo_url] : []
    });
    res.json({ message: 'Item moved to Trash (recoverable for 7 days)' });
  } catch (err) {
    console.error('Delete seserahan error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Wedding Moodboard & Inspiration Board ──

router.get('/moodboard', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(`
      SELECT m.*, COALESCE(u.display_name, u.username) AS uploaded_by_name
      FROM wedding_moodboard m
      LEFT JOIN users u ON m.uploaded_by = u.id
      ORDER BY m.created_at DESC, m.id DESC
    `);
    res.json({ items: rows });
  } catch (err) {
    console.error('Get moodboard error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/moodboard', imageOnlyUpload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Please upload an inspiration photo' });
    const title = String(req.body?.title || '').trim();
    if (!title || title.length > 120) {
      return res.status(400).json({ error: 'Title is required (max 120 chars)' });
    }
    const event_phase = req.body?.event_phase === 'lamaran' ? 'lamaran' : 'wedding';
    const category = String(req.body?.category || 'Decor').trim().slice(0, 60);
    const rawHex = String(req.body?.palette_hex || '').trim();
    const palette_hex = /^#[0-9a-fA-F]{6}$/.test(rawHex) ? rawHex : '';
    const notes = String(req.body?.notes || '').trim().slice(0, 400);

    const image_url = await saveMedia('wedding', req.file.originalname, req.file.buffer);
    const db = getDb();
    const { rows } = await db.query(
      `INSERT INTO wedding_moodboard (event_phase, category, title, image_url, palette_hex, notes, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [event_phase, category, title, image_url, palette_hex, notes, req.user.id]
    );
    res.status(201).json({ item: rows[0] });
  } catch (err) {
    console.error('Create moodboard item error:', err);
    res.status(500).json({ error: 'Could not save moodboard inspiration' });
  }
});

router.delete('/moodboard/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_moodboard WHERE id = $1 RETURNING id, image_url', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Moodboard item not found' });
    if (rows[0].image_url) {
      await deleteMedia(rows[0].image_url).catch(() => {});
    }
    res.json({ message: 'Moodboard item deleted' });
  } catch (err) {
    console.error('Delete moodboard item error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Rundown / Hari-H Event Timeline Builder (Lamaran, Akad, Resepsi) ──

const DEFAULT_RUNDOWNS = {
  lamaran: [
    { start_time: '07:00', end_time: '08:30', title: 'Persiapan, MUA & Busana Keluarga', pic: 'MUA & Keluarga', location: 'Rumah / Venue', notes: 'Cek kesiapan seserahan & cincin' },
    { start_time: '09:00', end_time: '09:30', title: 'Kedatangan Rombongan Keluarga Pria & Penyambutan', pic: 'WO / Panitia Keluarga', location: 'Pintu Masuk', notes: 'Penataan barisan pembawa seserahan' },
    { start_time: '09:30', end_time: '09:50', title: 'Pembukaan MC & Pembacaan Ayat Suci', pic: 'MC', location: 'Ruang Utama', notes: '' },
    { start_time: '09:50', end_time: '10:20', title: 'Sambutan, Penyampaian Maksud Lamaran & Jawaban', pic: 'Jubir Keluarga Pria & Wanita', location: 'Ruang Utama', notes: '' },
    { start_time: '10:20', end_time: '10:45', title: 'Penyematan Cincin & Penyerahan Seserahan Simbolis', pic: 'Ibu kedua mempelai', location: 'Backdrop Lamaran', notes: 'Siapkan fotografer close-up' },
    { start_time: '10:45', end_time: '11:15', title: 'Doa Penutup & Sesi Foto Keluarga Inti', pic: 'Fotografer & WO', location: 'Backdrop Lamaran', notes: '' },
    { start_time: '11:15', end_time: '12:30', title: 'Ramah Tamah & Makan Siang Bersama', pic: 'Catering & Keluarga', location: 'Area Makan', notes: 'Pembagian souvenir / hampers pulang' }
  ],
  akad: [
    { start_time: '05:30', end_time: '07:30', title: 'Makeup Pengantin, Ibu & Persiapan Busana Akad', pic: 'MUA & Attire', location: 'Ruang Rias', notes: 'Sarapan ringan sebelum makeup selesai' },
    { start_time: '07:30', end_time: '08:00', title: 'Beauty Shot & Kedatangan Penghulu + Saksi KUA', pic: 'Fotografer & WO', location: 'Area Akad', notes: 'Verifikasi berkas KUA & mahar' },
    { start_time: '08:00', end_time: '08:30', title: 'Kirab Kedatangan Calon Pengantin Pria & Pengalungan Melati', pic: 'WO & Keluarga', location: 'Pintu Masuk', notes: '' },
    { start_time: '08:30', end_time: '09:30', title: 'Prosesi Ijab Qobul, Penyerahan Mahar & Buku Nikah', pic: 'Penghulu, Wali & Saksi', location: 'Meja Akad', notes: 'Pastikan mic & audio jernih' },
    { start_time: '09:30', end_time: '10:15', title: 'Sungkeman & Sesi Foto Formal Keluarga', pic: 'MC & Fotografer', location: 'Pelaminan / Area Akad', notes: '' }
  ],
  resepsi: [
    { start_time: '10:15', end_time: '11:00', title: 'Retouch Makeup, Ganti Busana Resepsi & Briefing WO', pic: 'MUA & WO', location: 'Ruang Rias', notes: '' },
    { start_time: '11:00', end_time: '11:20', title: 'Grand Entrance / Kirab Pengantin menuju Pelaminan', pic: 'MC, WO & Entertainment', location: 'Ballroom / Hall', notes: 'Lagu masuk sudah di-cue' },
    { start_time: '11:20', end_time: '12:30', title: 'Sesi Salam & Foto Bersama Tamu VIP + Keluarga', pic: 'WO & Fotografer', location: 'Pelaminan', notes: '' },
    { start_time: '12:30', end_time: '13:15', title: 'Lempar Bouquet / Mingle dengan Teman & Sahabat', pic: 'MC & Entertainment', location: 'Hall Utama', notes: '' },
    { start_time: '13:15', end_time: '14:00', title: 'Closing Resepsi, Foto Tim Vendor & Pengamanan Kotak Amplop', pic: 'WO & PIC Keluarga', location: 'Pelaminan', notes: 'Serah terima kunci kotak amplop & sisa catering' }
  ]
};

router.get('/rundown', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(
      'SELECT * FROM wedding_rundown ORDER BY event_phase ASC, start_time ASC, sort_order ASC, id ASC'
    );
    res.json({ items: rows });
  } catch (err) {
    console.error('Get rundown error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/rundown/seed-defaults', async (req, res) => {
  try {
    const db = getDb();
    const phase = ['lamaran', 'akad', 'resepsi'].includes(req.body?.event_phase) ? req.body.event_phase : 'lamaran';
    const { rows: existing } = await db.query(
      'SELECT COUNT(*)::int AS count FROM wedding_rundown WHERE event_phase = $1',
      [phase]
    );
    if (existing[0].count > 0) {
      return res.status(400).json({ error: `Rundown for ${phase} already has timeline slots.` });
    }
    const defaults = DEFAULT_RUNDOWNS[phase] || [];
    for (let idx = 0; idx < defaults.length; idx++) {
      const slot = defaults[idx];
      await db.query(
        `INSERT INTO wedding_rundown (event_phase, start_time, end_time, title, pic, location, notes, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [phase, slot.start_time, slot.end_time, slot.title, slot.pic, slot.location, slot.notes, idx]
      );
    }
    const { rows } = await db.query(
      'SELECT * FROM wedding_rundown WHERE event_phase = $1 ORDER BY start_time ASC, sort_order ASC, id ASC',
      [phase]
    );
    res.status(201).json({ items: rows, count: rows.length });
  } catch (err) {
    console.error('Seed rundown error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/rundown',
  [
    body('event_phase').optional().isIn(['lamaran', 'akad', 'resepsi']),
    body('start_time').matches(/^\d{2}:\d{2}$/).withMessage('Start time must be HH:MM'),
    body('end_time').optional({ checkFalsy: true }).matches(/^\d{2}:\d{2}$/).withMessage('End time must be HH:MM'),
    body('title').trim().isLength({ min: 1, max: 160 }).withMessage('Activity title is required'),
    body('pic').optional().trim().isLength({ max: 100 }),
    body('location').optional().trim().isLength({ max: 120 }),
    body('notes').optional().trim().isLength({ max: 400 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const event_phase = ['lamaran', 'akad', 'resepsi'].includes(req.body.event_phase) ? req.body.event_phase : 'lamaran';
      const { rows } = await db.query(
        `INSERT INTO wedding_rundown (event_phase, start_time, end_time, title, pic, location, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [
          event_phase,
          req.body.start_time,
          req.body.end_time || '',
          req.body.title.trim(),
          (req.body.pic || 'WO / Keluarga').trim(),
          (req.body.location || '').trim(),
          (req.body.notes || '').trim()
        ]
      );
      res.status(201).json({ item: rows[0] });
    } catch (err) {
      console.error('Create rundown slot error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.put('/rundown/:id',
  [
    param('id').isInt().toInt(),
    body('event_phase').optional().isIn(['lamaran', 'akad', 'resepsi']),
    body('start_time').optional().matches(/^\d{2}:\d{2}$/),
    body('end_time').optional({ checkFalsy: true }).matches(/^\d{2}:\d{2}$/),
    body('title').optional().trim().isLength({ min: 1, max: 160 }),
    body('pic').optional().trim().isLength({ max: 100 }),
    body('location').optional().trim().isLength({ max: 120 }),
    body('notes').optional().trim().isLength({ max: 400 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const { rows: curRows } = await db.query('SELECT * FROM wedding_rundown WHERE id = $1', [req.params.id]);
      if (!curRows.length) return res.status(404).json({ error: 'Rundown slot not found' });
      const cur = curRows[0];
      const { rows } = await db.query(
        `UPDATE wedding_rundown
         SET event_phase = $1, start_time = $2, end_time = $3, title = $4, pic = $5, location = $6, notes = $7
         WHERE id = $8 RETURNING *`,
        [
          req.body.event_phase ?? cur.event_phase,
          req.body.start_time ?? cur.start_time,
          req.body.end_time !== undefined ? req.body.end_time : cur.end_time,
          req.body.title ?? cur.title,
          req.body.pic !== undefined ? req.body.pic : cur.pic,
          req.body.location !== undefined ? req.body.location : cur.location,
          req.body.notes !== undefined ? req.body.notes : cur.notes,
          req.params.id
        ]
      );
      res.json({ item: rows[0] });
    } catch (err) {
      console.error('Update rundown slot error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.delete('/rundown/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_rundown WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Rundown slot not found' });
    res.json({ message: 'Rundown slot deleted' });
  } catch (err) {
    console.error('Delete rundown slot error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Shared Couple Calendar Export (RFC-5545 .ics) ──

function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function toIcsDate(iso) {
  return String(iso || '').replace(/-/g, '').slice(0, 8);
}

router.get('/calendar.ics', async (req, res) => {
  try {
    const db = getDb();
    const [settingsRes, tasksRes, vendorsRes, notesRes, coupleRes] = await Promise.all([
      db.query('SELECT title, engagement_date, wedding_date, rsvp_venue FROM wedding_settings ORDER BY id ASC LIMIT 1'),
      db.query('SELECT id, title, due_date, category, is_completed FROM wedding_tasks WHERE due_date IS NOT NULL'),
      db.query("SELECT id, name, category, due_date, total_price, paid_amount FROM wedding_vendors WHERE due_date IS NOT NULL AND status != 'cancelled'"),
      db.query('SELECT id, topic, meeting_date, location FROM wedding_notes WHERE meeting_date IS NOT NULL'),
      db.query('SELECT id, title, event_date, category, content FROM couple_events')
    ]);

    const settings = settingsRes.rows[0] || {};
    const dtstamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Ours//Wedding & Couple Planner//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${escapeIcsText(settings.title || 'Our Wedding')}`
    ];

    const addEvent = (uid, dateIso, summary, description = '', location = '') => {
      if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return;
      const d = toIcsDate(dateIso);
      const nextDay = new Date(`${dateIso}T00:00:00Z`);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      const dEnd = toIcsDate(nextDay.toISOString().slice(0, 10));
      lines.push(
        'BEGIN:VEVENT',
        `UID:${uid}@ourverse.my.id`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART;VALUE=DATE:${d}`,
        `DTEND;VALUE=DATE:${dEnd}`,
        `SUMMARY:${escapeIcsText(summary)}`
      );
      if (description) lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
      if (location) lines.push(`LOCATION:${escapeIcsText(location)}`);
      lines.push('END:VEVENT');
    };

    if (settings.engagement_date) {
      addEvent('milestone-lamaran', settings.engagement_date, '💍 Lamaran / Engagement Day', settings.title || 'Our Engagement', settings.rsvp_venue || '');
    }
    if (settings.wedding_date) {
      addEvent('milestone-wedding', settings.wedding_date, `✨ ${settings.title || 'Our Wedding'}`, 'Wedding Day', settings.rsvp_venue || '');
    }
    for (const t of tasksRes.rows) {
      if (!t.is_completed) {
        addEvent(`task-${t.id}`, t.due_date, `Task: ${t.title}`, `Category: ${t.category || 'Wedding'}`);
      }
    }
    for (const v of vendorsRes.rows) {
      const rem = Math.max(0, Number(v.total_price || 0) - Number(v.paid_amount || 0));
      if (rem > 0) {
        addEvent(`vendor-${v.id}`, v.due_date, `Payment Due: ${v.name}`, `Remaining: Rp ${rem.toLocaleString('id-ID')} (${v.category || 'Vendor'})`);
      }
    }
    for (const n of notesRes.rows) {
      addEvent(`meeting-${n.id}`, n.meeting_date, `Meeting: ${n.topic}`, 'Recorded in Ours Wedding Notes Hub', n.location || '');
    }
    for (const c of coupleRes.rows) {
      addEvent(`couple-${c.id}`, c.event_date, `${c.title}`, c.content || `Ours Journal (${c.category})`);
    }

    lines.push('END:VCALENDAR');

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Ours-Wedding-Calendar.ics"');
    res.send(lines.join('\r\n'));
  } catch (err) {
    console.error('Calendar ICS export error:', err);
    res.status(500).json({ error: 'Could not export calendar' });
  }
});

// ── Public RSVP Link Settings (General + Per-Guest Token) & Angpao / Gift Sync ──

function generateRsvpToken() {
  return crypto.randomBytes(12).toString('base64url');
}

router.get('/rsvp-settings', async (req, res) => {
  try {
    const db = getDb();
    const s = await ensureSettingsRow(db);
    res.json({
      rsvp: {
        rsvp_enabled: Boolean(s.rsvp_enabled),
        rsvp_token: s.rsvp_token || null,
        rsvp_message: s.rsvp_message || '',
        rsvp_venue: s.rsvp_venue || '',
        rsvp_event_time: s.rsvp_event_time || ''
      }
    });
  } catch (err) {
    console.error('Get RSVP settings error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put(
  '/rsvp-settings',
  [
    body('rsvp_enabled').optional().isBoolean(),
    body('regenerate').optional().isBoolean(),
    body('rsvp_message').optional().trim().isLength({ max: 600 }),
    body('rsvp_venue').optional().trim().isLength({ max: 200 }),
    body('rsvp_event_time').optional().trim().isLength({ max: 120 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const cur = await ensureSettingsRow(db);
      const nextEnabled = req.body.rsvp_enabled !== undefined ? Boolean(req.body.rsvp_enabled) : Boolean(cur.rsvp_enabled);
      let nextToken = cur.rsvp_token || null;
      if (req.body.regenerate || (nextEnabled && !nextToken)) {
        nextToken = generateRsvpToken();
      }
      const nextMessage = req.body.rsvp_message !== undefined ? req.body.rsvp_message : (cur.rsvp_message || '');
      const nextVenue = req.body.rsvp_venue !== undefined ? req.body.rsvp_venue : (cur.rsvp_venue || '');
      const nextTime = req.body.rsvp_event_time !== undefined ? req.body.rsvp_event_time : (cur.rsvp_event_time || '');

      const { rows } = await db.query(
        `UPDATE wedding_settings
         SET rsvp_enabled = $1, rsvp_token = $2, rsvp_message = $3, rsvp_venue = $4, rsvp_event_time = $5, updated_at = NOW()
         WHERE id = $6
         RETURNING rsvp_enabled, rsvp_token, rsvp_message, rsvp_venue, rsvp_event_time`,
        [nextEnabled, nextToken, nextMessage, nextVenue, nextTime, cur.id]
      );
      res.json({ rsvp: rows[0] });
    } catch (err) {
      console.error('Update RSVP settings error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.post('/guests/:id/rsvp-token', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT * FROM wedding_guests WHERE id = $1', [req.params.id]);
    if (!curRows.length) return res.status(404).json({ error: 'Guest not found' });
    if (curRows[0].rsvp_token && !req.body?.regenerate) {
      return res.json({ guest: curRows[0], token: curRows[0].rsvp_token });
    }
    const token = generateRsvpToken();
    const { rows } = await db.query(
      'UPDATE wedding_guests SET rsvp_token = $1 WHERE id = $2 RETURNING *',
      [token, req.params.id]
    );
    res.json({ guest: rows[0], token });
  } catch (err) {
    console.error('Generate guest RSVP token error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/guests/:id/sync-gift', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT * FROM wedding_guests WHERE id = $1', [req.params.id]);
    if (!curRows.length) return res.status(404).json({ error: 'Guest not found' });
    const g = curRows[0];

    if (g.gift_synced_tx_id) {
      const { rows: txCheck } = await db.query('SELECT id FROM wedding_transactions WHERE id = $1', [g.gift_synced_tx_id]);
      if (txCheck.length > 0) {
        return res.json({ guest: g, alreadySynced: true, txId: g.gift_synced_tx_id });
      }
    }

    const amount = Number(g.gift_amount || 0);
    if (amount <= 0) {
      return res.status(400).json({ error: 'Enter a positive gift / angpao amount first before syncing.' });
    }

    const today = new Date().toISOString().split('T')[0];
    const typeLabel = g.gift_type === 'transfer' ? 'Transfer' : 'Angpao / Cash';
    const note = `Gift (${typeLabel}) from ${g.name}${g.gift_note ? ` — ${g.gift_note}` : ''}`.slice(0, 290);

    const { rows: txRows } = await db.query(
      `INSERT INTO wedding_transactions (user_id, type, event_phase, category, amount, date, note)
       VALUES ($1, 'income', 'wedding', 'Angpao / Wedding Gift', $2, $3, $4)
       RETURNING *`,
      [req.user.id, amount, today, note]
    );
    const tx = txRows[0];

    const { rows: updated } = await db.query(
      'UPDATE wedding_guests SET gift_synced_tx_id = $1 WHERE id = $2 RETURNING *',
      [tx.id, g.id]
    );
    res.status(201).json({ guest: updated[0], transaction: { ...tx, amount: Number(tx.amount || 0) } });
  } catch (err) {
    console.error('Sync guest gift error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Seating Chart / Table Planner ──

router.get('/tables', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('SELECT * FROM wedding_tables ORDER BY sort_order ASC, id ASC');
    res.json({ tables: rows });
  } catch (err) {
    console.error('Get wedding tables error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post(
  '/tables',
  [
    body('name').trim().isLength({ min: 1, max: 60 }).withMessage('Table name is required'),
    body('zone').optional().trim().isLength({ max: 60 }),
    body('capacity').optional().isInt({ min: 1, max: 50 }),
    body('notes').optional().trim().isLength({ max: 300 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const { name, zone = 'Main', capacity = 8, notes = '' } = req.body;
      const { rows } = await db.query(
        'INSERT INTO wedding_tables (name, zone, capacity, notes) VALUES ($1, $2, $3, $4) RETURNING *',
        [name.trim(), zone.trim() || 'Main', Number(capacity) || 8, notes.trim()]
      );
      res.status(201).json({ table: rows[0] });
    } catch (err) {
      console.error('Create wedding table error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.put(
  '/tables/:id',
  [
    param('id').isInt().toInt(),
    body('name').optional().trim().isLength({ min: 1, max: 60 }),
    body('zone').optional().trim().isLength({ max: 60 }),
    body('capacity').optional().isInt({ min: 1, max: 50 }),
    body('notes').optional().trim().isLength({ max: 300 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const { rows: curRows } = await db.query('SELECT * FROM wedding_tables WHERE id = $1', [req.params.id]);
      if (!curRows.length) return res.status(404).json({ error: 'Table not found' });
      const cur = curRows[0];
      const nextName = req.body.name !== undefined ? req.body.name.trim() : cur.name;
      const { rows } = await db.query(
        'UPDATE wedding_tables SET name = $1, zone = $2, capacity = $3, notes = $4 WHERE id = $5 RETURNING *',
        [
          nextName,
          req.body.zone !== undefined ? req.body.zone.trim() : cur.zone,
          req.body.capacity !== undefined ? Number(req.body.capacity) : cur.capacity,
          req.body.notes !== undefined ? req.body.notes.trim() : cur.notes,
          req.params.id
        ]
      );
      // Keep guests' table_name in sync if table was renamed
      if (nextName !== cur.name) {
        await db.query('UPDATE wedding_guests SET table_name = $1 WHERE table_name = $2', [nextName, cur.name]);
      }
      res.json({ table: rows[0] });
    } catch (err) {
      console.error('Update wedding table error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.delete('/tables/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_tables WHERE id = $1 RETURNING *', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Table not found' });
    await db.query("UPDATE wedding_guests SET table_name = '' WHERE table_name = $1", [rows[0].name]);
    res.json({ message: 'Table deleted' });
  } catch (err) {
    console.error('Delete wedding table error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Shared Couple Calendar Journal & Calm Reminders ──

const VALID_COUPLE_EVENT_CATS = ['moment', 'reminder', 'reflection', 'appreciation', 'promise'];

const DEFAULT_CALM_REMINDERS = [
  {
    title: 'Kita satu tim, bukan saling melawan',
    category: 'reminder',
    content: 'Yang kita lawan adalah masalahnya, bukan pasangan sendiri.',
    is_pinned: true
  },
  {
    title: 'Jeda 20–30 menit saat emosi sedang naik',
    category: 'reminder',
    content: 'Tidak apa-apa minta waktu sebentar untuk tenang, lalu lanjut bicara baik-baik.',
    is_pinned: true
  },
  {
    title: 'Hindari bahas masalah berat lewat chat panjang',
    category: 'reminder',
    content: 'Nada chat mudah disalahpahami — telepon atau bicara langsung jauh lebih menenangkan.',
    is_pinned: true
  },
  {
    title: 'Mulai dengan "Aku merasa..." bukan menyalahkan',
    category: 'reminder',
    content: 'Ceritakan perasaan dan kebutuhan kita tanpa menghakimi niat pasangan.',
    is_pinned: true
  }
];

router.get('/couple-events', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(`
      SELECT ce.*, COALESCE(u.display_name, u.username, '') AS author_name
      FROM couple_events ce
      LEFT JOIN users u ON ce.created_by = u.id
      ORDER BY ce.is_pinned DESC, ce.event_date DESC, ce.id DESC
    `);
    res.json({ events: rows });
  } catch (err) {
    console.error('Get couple events error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/couple-events/seed-defaults', async (req, res) => {
  try {
    const db = getDb();
    const { rows: existing } = await db.query(
      "SELECT COUNT(*)::int AS count FROM couple_events WHERE category = 'reminder'"
    );
    if (existing[0].count > 0) {
      return res.status(400).json({ error: 'Calm reminders already exist.' });
    }
    const today = new Date().toISOString().slice(0, 10);
    for (const item of DEFAULT_CALM_REMINDERS) {
      await db.query(
        `INSERT INTO couple_events (title, event_date, category, content, is_pinned, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [item.title, today, item.category, item.content, item.is_pinned, req.user.id]
      );
    }
    const { rows } = await db.query(
      "SELECT * FROM couple_events WHERE category = 'reminder' ORDER BY id ASC"
    );
    res.status(201).json({ events: rows, count: rows.length });
  } catch (err) {
    console.error('Seed couple reminders error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post(
  '/couple-events',
  [
    body('title').trim().isLength({ min: 1, max: 140 }).withMessage('Title is required'),
    body('event_date').matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('Date must be YYYY-MM-DD'),
    body('category').optional().isIn(VALID_COUPLE_EVENT_CATS),
    body('content').optional().trim().isLength({ max: 1000 }),
    body('is_pinned').optional().isBoolean()
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const category = VALID_COUPLE_EVENT_CATS.includes(req.body.category) ? req.body.category : 'moment';
      const { rows } = await db.query(
        `INSERT INTO couple_events (title, event_date, category, content, is_pinned, created_by)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          req.body.title.trim(),
          req.body.event_date,
          category,
          (req.body.content || '').trim(),
          Boolean(req.body.is_pinned),
          req.user.id
        ]
      );
      res.status(201).json({ event: rows[0] });
    } catch (err) {
      console.error('Create couple event error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.put(
  '/couple-events/:id',
  [
    param('id').isInt().toInt(),
    body('title').optional().trim().isLength({ min: 1, max: 140 }),
    body('event_date').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
    body('category').optional().isIn(VALID_COUPLE_EVENT_CATS),
    body('content').optional().trim().isLength({ max: 1000 }),
    body('is_pinned').optional().isBoolean()
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const db = getDb();
      const { rows: curRows } = await db.query('SELECT * FROM couple_events WHERE id = $1', [req.params.id]);
      if (!curRows.length) return res.status(404).json({ error: 'Entry not found' });
      const cur = curRows[0];
      const { rows } = await db.query(
        `UPDATE couple_events
         SET title = $1, event_date = $2, category = $3, content = $4, is_pinned = $5, updated_at = NOW()
         WHERE id = $6 RETURNING *`,
        [
          req.body.title !== undefined ? req.body.title.trim() : cur.title,
          req.body.event_date ?? cur.event_date,
          req.body.category ?? cur.category,
          req.body.content !== undefined ? req.body.content.trim() : cur.content,
          req.body.is_pinned !== undefined ? Boolean(req.body.is_pinned) : Boolean(cur.is_pinned),
          req.params.id
        ]
      );
      res.json({ event: rows[0] });
    } catch (err) {
      console.error('Update couple event error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

router.patch('/couple-events/:id/pin', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(
      'UPDATE couple_events SET is_pinned = NOT is_pinned, updated_at = NOW() WHERE id = $1 RETURNING *',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Entry not found' });
    res.json({ event: rows[0] });
  } catch (err) {
    console.error('Pin couple event error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/couple-events/:id/attachments', [param('id').isInt().toInt()], attachmentUpload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const db = getDb();
    const { rows: curRows } = await db.query('SELECT * FROM couple_events WHERE id = $1', [req.params.id]);
    if (!curRows.length) return res.status(404).json({ error: 'Entry not found' });

    const relPath = await saveMedia('wedding', req.file.originalname, req.file.buffer);
    const currentAtts = Array.isArray(curRows[0].attachments) ? curRows[0].attachments : [];
    const newAtt = {
      url: relPath,
      name: String(req.file.originalname || 'Proof').slice(0, 120),
      mime: String(req.file.mimetype || 'application/octet-stream').slice(0, 80)
    };
    const nextAtts = [...currentAtts, newAtt].slice(0, 12);

    const { rows } = await db.query(
      'UPDATE couple_events SET attachments = $1::jsonb, updated_at = NOW() WHERE id = $2 RETURNING *',
      [JSON.stringify(nextAtts), req.params.id]
    );
    res.status(201).json({ event: rows[0], attachment: newAtt });
  } catch (err) {
    console.error('Upload couple event attachment error:', err);
    res.status(500).json({ error: 'Could not upload proof attachment' });
  }
});

router.delete('/couple-events/:id/attachments', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const targetUrl = String(req.body?.url || req.query?.url || '').trim();
    if (!targetUrl) return res.status(400).json({ error: 'Attachment URL is required' });

    const { rows: curRows } = await db.query('SELECT * FROM couple_events WHERE id = $1', [req.params.id]);
    if (!curRows.length) return res.status(404).json({ error: 'Entry not found' });

    const currentAtts = Array.isArray(curRows[0].attachments) ? curRows[0].attachments : [];
    const nextAtts = currentAtts.filter((a) => a.url !== targetUrl);

    const { rows } = await db.query(
      'UPDATE couple_events SET attachments = $1::jsonb, updated_at = NOW() WHERE id = $2 RETURNING *',
      [JSON.stringify(nextAtts), req.params.id]
    );
    await deleteMedia(targetUrl).catch(() => {});
    res.json({ event: rows[0] });
  } catch (err) {
    console.error('Delete couple event attachment error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/couple-events/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM couple_events WHERE id = $1 RETURNING *', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Entry not found' });
    const row = rows[0];
    const atts = Array.isArray(row.attachments) ? row.attachments : [];
    const mediaPaths = atts.map((a) => a?.url).filter(Boolean);
    await moveToTrash(db, {
      entityType: 'couple_event',
      entityId: row.id,
      label: `${row.title} (${row.event_date})`,
      payload: row,
      deletedBy: req.user.id,
      mediaPaths
    });
    res.json({ message: 'Entry moved to Trash (recoverable for 7 days)' });
  } catch (err) {
    console.error('Delete couple event error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Wedding Documents & KUA Checklist Vault ──

const VALID_DOC_CATS = ['kua', 'vendor_contract', 'payment_proof', 'family_doc', 'other'];
const VALID_DOC_PHASES = ['lamaran', 'wedding', 'general'];
const VALID_DOC_STATUSES = ['needed', 'in_progress', 'ready'];

const DEFAULT_KUA_DOCUMENTS = [
  { title: 'Scan KTP & KK Kedua Mempelai', category: 'kua', event_phase: 'wedding', owner: 'together', notes: 'Fotokopi & file digital KTP + Kartu Keluarga Hafi & Lila' },
  { title: 'Surat Pengantar RT/RW & Formulir N1–N4 Kelurahan', category: 'kua', event_phase: 'wedding', owner: 'together', notes: 'Diurus di kelurahan sesuai domisili KTP masing-masing' },
  { title: 'Akta Kelahiran & Ijazah Terakhir (Kedua Mempelai)', category: 'kua', event_phase: 'wedding', owner: 'together', notes: 'Untuk verifikasi data nama & orang tua di KUA' },
  { title: 'Pas Foto Latar Biru 2x3 (4 lbr) & 4x6 (2 lbr)', category: 'kua', event_phase: 'wedding', owner: 'together', notes: 'Simpan juga file softcopy resolusi tinggi untuk daftar online Simkah' },
  { title: 'Surat Keterangan Sehat & Imunisasi TT Catin (Puskesmas)', category: 'kua', event_phase: 'wedding', owner: 'together', notes: 'Diambil di puskesmas terdekat sebelum daftar KUA' },
  { title: 'Surat Rekomendasi Numpang Nikah (Jika Beda Kecamatan)', category: 'kua', event_phase: 'wedding', owner: 'together', notes: 'Diperlukan bila akad berlangsung di luar kecamatan domisili KTP' },
  { title: 'Fotokopi KTP Orang Tua / Wali Nikah & 2 Saksi', category: 'family_doc', event_phase: 'wedding', owner: 'together', notes: 'Siapkan jauh hari agar tidak tercecer saat daftar KUA' },
  { title: 'Kontrak & Rincian Paket Venue / Gedung', category: 'vendor_contract', event_phase: 'wedding', owner: 'together', notes: 'Simpan PDF kontrak final + jadwal pelunasan' },
  { title: 'Kontrak & Menu Final Catering', category: 'vendor_contract', event_phase: 'wedding', owner: 'together', notes: 'Pastikan jumlah pax, bonus stall, dan jadwal test food tercatat' },
  { title: 'Kuitansi DP & Bukti Transfer Vendor Utama', category: 'payment_proof', event_phase: 'general', owner: 'together', notes: 'Kumpulkan seluruh bukti DP agar mudah rekonsiliasi' }
];

router.get('/documents', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(`
      SELECT d.*, v.name AS vendor_name
      FROM wedding_documents d
      LEFT JOIN wedding_vendors v ON d.vendor_id = v.id
      ORDER BY CASE WHEN d.status = 'needed' THEN 0 WHEN d.status = 'in_progress' THEN 1 ELSE 2 END,
               d.due_date ASC NULLS LAST,
               d.id DESC
    `);
    const total = rows.length;
    const ready = rows.filter((d) => d.status === 'ready').length;
    res.json({
      documents: rows,
      summary: {
        total,
        ready,
        inProgress: rows.filter((d) => d.status === 'in_progress').length,
        needed: rows.filter((d) => d.status === 'needed').length,
        progressPct: total > 0 ? Math.round((ready / total) * 100) : 0
      }
    });
  } catch (err) {
    console.error('Get wedding documents error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/documents/seed-kua', async (req, res) => {
  try {
    const db = getDb();
    const { rows: existing } = await db.query('SELECT LOWER(TRIM(title)) AS title FROM wedding_documents');
    const existingSet = new Set(existing.map((r) => r.title));
    let inserted = 0;

    for (const item of DEFAULT_KUA_DOCUMENTS) {
      if (existingSet.has(item.title.toLowerCase().trim())) continue;
      await db.query(
        `INSERT INTO wedding_documents (title, category, event_phase, status, owner, notes, uploaded_by)
         VALUES ($1, $2, $3, 'needed', $4, $5, $6)`,
        [item.title, item.category, item.event_phase, item.owner, item.notes, req.user.id]
      );
      inserted++;
    }

    res.status(201).json({ count: inserted, message: inserted > 0 ? `Added ${inserted} starter KUA & contract items` : 'KUA checklist already exists' });
  } catch (err) {
    console.error('Seed KUA documents error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post(
  '/documents',
  attachmentUpload.single('file'),
  [
    body('title').trim().isLength({ min: 1, max: 160 }).withMessage('Document title is required'),
    body('category').optional().isIn(VALID_DOC_CATS),
    body('event_phase').optional().isIn(VALID_DOC_PHASES),
    body('status').optional().isIn(VALID_DOC_STATUSES),
    body('owner').optional().trim().isLength({ max: 60 }),
    body('due_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/),
    body('notes').optional().trim().isLength({ max: 1000 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    try {
      const db = getDb();
      let file_path = null;
      let file_name = null;
      let file_mime = null;
      let file_size = 0;
      if (req.file) {
        file_path = await saveMedia('wedding-docs', req.file.originalname, req.file.buffer);
        file_name = String(req.file.originalname || 'Document').slice(0, 140);
        file_mime = String(req.file.mimetype || 'application/octet-stream').slice(0, 100);
        file_size = Number(req.file.size || 0);
      }

      const vendorId = req.body.vendor_id ? parseInt(req.body.vendor_id, 10) : null;
      const status = req.body.status || (req.file ? 'ready' : 'needed');
      const { rows } = await db.query(
        `INSERT INTO wedding_documents (title, category, event_phase, status, owner, file_path, file_name, file_mime, file_size, vendor_id, due_date, notes, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING *`,
        [
          req.body.title.trim(),
          VALID_DOC_CATS.includes(req.body.category) ? req.body.category : 'kua',
          VALID_DOC_PHASES.includes(req.body.event_phase) ? req.body.event_phase : 'wedding',
          VALID_DOC_STATUSES.includes(status) ? status : 'needed',
          (req.body.owner || 'together').trim(),
          file_path,
          file_name,
          file_mime,
          file_size,
          Number.isInteger(vendorId) && vendorId > 0 ? vendorId : null,
          req.body.due_date || null,
          (req.body.notes || '').trim(),
          req.user.id
        ]
      );

      res.status(201).json({ document: rows[0] });
    } catch (err) {
      console.error('Create wedding document error:', err);
      res.status(500).json({ error: 'Could not save document' });
    }
  }
);

router.put(
  '/documents/:id',
  attachmentUpload.single('file'),
  [
    param('id').isInt().toInt(),
    body('title').optional().trim().isLength({ min: 1, max: 160 }),
    body('category').optional().isIn(VALID_DOC_CATS),
    body('event_phase').optional().isIn(VALID_DOC_PHASES),
    body('status').optional().isIn(VALID_DOC_STATUSES),
    body('owner').optional().trim().isLength({ max: 60 }),
    body('due_date').optional({ nullable: true, checkFalsy: true }).matches(/^\d{4}-\d{2}-\d{2}$/),
    body('notes').optional().trim().isLength({ max: 1000 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    try {
      const db = getDb();
      const { rows: curRows } = await db.query('SELECT * FROM wedding_documents WHERE id = $1', [req.params.id]);
      if (!curRows.length) return res.status(404).json({ error: 'Document not found' });
      const cur = curRows[0];

      let file_path = cur.file_path;
      let file_name = cur.file_name;
      let file_mime = cur.file_mime;
      let file_size = Number(cur.file_size || 0);
      let nextStatus = req.body.status !== undefined ? req.body.status : cur.status;

      if (req.file) {
        const oldPath = cur.file_path;
        file_path = await saveMedia('wedding-docs', req.file.originalname, req.file.buffer);
        file_name = String(req.file.originalname || 'Document').slice(0, 140);
        file_mime = String(req.file.mimetype || 'application/octet-stream').slice(0, 100);
        file_size = Number(req.file.size || 0);
        if (req.body.status === undefined) nextStatus = 'ready';
        if (oldPath) await deleteMedia(oldPath).catch(() => {});
      } else if (req.body.remove_file === true || req.body.remove_file === 'true') {
        if (cur.file_path) await deleteMedia(cur.file_path).catch(() => {});
        file_path = null;
        file_name = null;
        file_mime = null;
        file_size = 0;
      }

      const vendorId = req.body.vendor_id !== undefined
        ? (req.body.vendor_id ? parseInt(req.body.vendor_id, 10) : null)
        : cur.vendor_id;

      const { rows } = await db.query(
        `UPDATE wedding_documents
         SET title = $1, category = $2, event_phase = $3, status = $4, owner = $5,
             file_path = $6, file_name = $7, file_mime = $8, file_size = $9,
             vendor_id = $10, due_date = $11, notes = $12, updated_at = NOW()
         WHERE id = $13
         RETURNING *`,
        [
          req.body.title !== undefined ? req.body.title.trim() : cur.title,
          req.body.category !== undefined ? req.body.category : cur.category,
          req.body.event_phase !== undefined ? req.body.event_phase : cur.event_phase,
          nextStatus,
          req.body.owner !== undefined ? req.body.owner.trim() : cur.owner,
          file_path,
          file_name,
          file_mime,
          file_size,
          Number.isInteger(vendorId) && vendorId > 0 ? vendorId : null,
          req.body.due_date !== undefined ? (req.body.due_date || null) : cur.due_date,
          req.body.notes !== undefined ? req.body.notes.trim() : cur.notes,
          req.params.id
        ]
      );

      res.json({ document: rows[0] });
    } catch (err) {
      console.error('Update wedding document error:', err);
      res.status(500).json({ error: 'Could not update document' });
    }
  }
);

router.delete('/documents/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('DELETE FROM wedding_documents WHERE id = $1 RETURNING *', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Document not found' });
    const row = rows[0];
    await moveToTrash(db, {
      entityType: 'wedding_document',
      entityId: row.id,
      label: row.title,
      payload: row,
      deletedBy: req.user.id,
      mediaPaths: row.file_path ? [row.file_path] : []
    });
    res.json({ message: 'Document moved to Trash (recoverable for 7 days)' });
  } catch (err) {
    console.error('Delete wedding document error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── Time Capsule Letters (Surat Kapsul Waktu — server-enforced unlock) ────
router.get('/capsules', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(
      `SELECT c.*,
              COALESCE(a.display_name, a.username, '') AS author_name,
              COALESCE(r.display_name, r.username, '') AS recipient_name
       FROM time_capsules c
       LEFT JOIN users a ON c.author_id = a.id
       LEFT JOIN users r ON c.recipient_id = r.id
       ORDER BY c.unlock_date ASC, c.created_at DESC`
    );
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayIso = today.toISOString().split('T')[0];

    const capsules = rows.map((row) => {
      const unlockStr = String(row.unlock_date || '');
      const isLocked = unlockStr > todayIso;
      let daysRemaining = 0;
      if (isLocked && /^\d{4}-\d{2}-\d{2}$/.test(unlockStr)) {
        const target = new Date(`${unlockStr}T00:00:00`);
        daysRemaining = Math.max(1, Math.ceil((target.getTime() - today.getTime()) / 86400000));
      }
      return {
        id: row.id,
        title: row.title,
        // Strictly withhold content from wire until unlock_date <= today
        content: isLocked ? null : row.content,
        unlock_date: unlockStr,
        is_locked: isLocked,
        days_remaining: daysRemaining,
        author_id: row.author_id,
        author_name: row.author_name,
        recipient_id: row.recipient_id,
        recipient_name: row.recipient_name,
        is_author: Number(row.author_id) === Number(req.user.id),
        opened_at: row.opened_at,
        created_at: row.created_at
      };
    });

    res.json({
      capsules,
      summary: {
        total: capsules.length,
        locked: capsules.filter((c) => c.is_locked).length,
        unlocked: capsules.filter((c) => !c.is_locked).length
      }
    });
  } catch (err) {
    console.error('Get time capsules error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post(
  '/capsules',
  [
    body('title').trim().isLength({ min: 1, max: 140 }).withMessage('Title is required'),
    body('content').trim().isLength({ min: 1, max: 5000 }).withMessage('Letter content is required'),
    body('unlock_date').matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('Valid unlock date (YYYY-MM-DD) is required')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    try {
      const db = getDb();
      let recipientId = req.body.recipient_id ? parseInt(req.body.recipient_id, 10) : null;
      if (!recipientId) {
        const { rows: others } = await db.query('SELECT id FROM users WHERE id != $1 ORDER BY id ASC LIMIT 1', [req.user.id]);
        recipientId = others[0]?.id || req.user.id;
      }

      const { rows } = await db.query(
        `INSERT INTO time_capsules (title, content, unlock_date, author_id, recipient_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [req.body.title.trim(), req.body.content.trim(), req.body.unlock_date, req.user.id, recipientId]
      );
      const created = rows[0];
      const todayIso = new Date().toISOString().split('T')[0];
      const isLocked = created.unlock_date > todayIso;

      if (recipientId && Number(recipientId) !== Number(req.user.id)) {
        sendPushToUser(recipientId, {
          title: `💌 Time Capsule Sealed`,
          body: `${req.user.display_name || req.user.username} sealed "${created.title}" — opens ${created.unlock_date}`,
          url: '/wedding?tab=calendar&sub=calendar',
          category: 'wedding'
        }).catch(() => {});
      }

      res.status(201).json({
        capsule: {
          ...created,
          content: isLocked ? null : created.content,
          is_locked: isLocked
        }
      });
    } catch (err) {
      console.error('Create time capsule error:', err);
      res.status(500).json({ error: 'Could not save time capsule' });
    }
  }
);

router.post('/capsules/:id/open', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('SELECT * FROM time_capsules WHERE id = $1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Time capsule not found' });
    const cap = rows[0];
    const todayIso = new Date().toISOString().split('T')[0];
    if (String(cap.unlock_date) > todayIso) {
      return res.status(403).json({ error: `This letter is sealed until ${cap.unlock_date}` });
    }
    const { rows: updated } = await db.query(
      'UPDATE time_capsules SET opened_at = COALESCE(opened_at, NOW()) WHERE id = $1 RETURNING *',
      [req.params.id]
    );
    res.json({ capsule: { ...updated[0], is_locked: false } });
  } catch (err) {
    console.error('Open time capsule error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/capsules/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query('SELECT * FROM time_capsules WHERE id = $1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Time capsule not found' });
    const row = rows[0];
    if (row.author_id && Number(row.author_id) !== Number(req.user.id) && !req.user.is_admin) {
      return res.status(403).json({ error: 'Only the author can delete this time capsule' });
    }
    await db.query('DELETE FROM time_capsules WHERE id = $1', [req.params.id]);
    await moveToTrash(db, {
      entityType: 'time_capsule',
      entityId: row.id,
      label: `💌 ${row.title}`,
      payload: row,
      deletedBy: req.user.id
    });
    res.json({ message: 'Time capsule moved to Trash (recoverable for 7 days)' });
  } catch (err) {
    console.error('Delete time capsule error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.checkAndSendVendorPaymentReminders = checkAndSendVendorPaymentReminders;

module.exports = router;
