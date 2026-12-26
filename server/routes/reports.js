/**
 * Reports, Excel Export (Live & Fillable Template), and Fail-Safe Backup Vault Routes
 * Mounted at /api/reports — 100% authenticated
 */

const express = require('express');
const router = express.Router();
const { getDb } = require('../db/connection');
const { authenticateToken } = require('../middleware/auth');
const { backupLimiter } = require('../middleware/rateLimit');
const { buildWorkbookBuffer } = require('../services/xlsxBuilder');
const {
  exportFullDatabaseSnapshot,
  saveRollingDiskBackup,
  listDiskBackups,
  readDiskBackup,
  restoreDatabaseSnapshot,
  buildWeeklyReportData,
  sendWeeklyEmailDigest,
  readSchedulerState
} = require('../services/backupService');

router.use(authenticateToken);

// ── 1. Weekly Progress & Finance Report ──

router.get('/weekly', async (req, res) => {
  try {
    const db = getDb();
    const weekOffset = parseInt(req.query.weekOffset || '0', 10) || 0;
    const report = await buildWeeklyReportData(db, weekOffset);
    res.json({ report });
  } catch (err) {
    console.error('Weekly report error:', err);
    res.status(500).json({ error: 'Could not generate weekly report' });
  }
});

router.post('/weekly/send-email', backupLimiter, async (req, res) => {
  try {
    const db = getDb();
    const result = await sendWeeklyEmailDigest(db);
    res.json({
      message: `Weekly report sent to ${result.sentCount} email${result.sentCount > 1 ? 's' : ''}!`,
      ...result
    });
  } catch (err) {
    console.error('Weekly email error:', err);
    res.status(400).json({ error: err.message || 'Could not send weekly email report' });
  }
});

// ── 2. Excel (.xlsx) Export — Full Live Workbook (9 Sheets) ──

router.get('/export/excel', async (req, res) => {
  try {
    const db = getDb();
    const today = new Date().toISOString().split('T')[0];

    const [
      weekly,
      dailyFinRes,
      wedTxRes,
      invRes,
      tasksRes,
      vendorsRes,
      guestsRes,
      seserahanRes,
      notesRes,
      budgetItemsRes,
      rundownRes
    ] = await Promise.all([
      buildWeeklyReportData(db, 0),
      db.query(`
        SELECT f.date, f.type, f.category, f.amount, f.split_type, f.note, COALESCE(u.display_name, u.username) AS by_user
        FROM finance_entries f
        LEFT JOIN users u ON f.user_id = u.id
        ORDER BY f.date DESC, f.id DESC
      `),
      db.query(`
        SELECT w.date, w.event_phase, w.type, w.category, w.amount, w.note, COALESCE(u.display_name, u.username) AS by_user
        FROM wedding_transactions w
        LEFT JOIN users u ON w.user_id = u.id
        ORDER BY w.date DESC, w.id DESC
      `),
      db.query(`
        SELECT i.platform, i.name, i.asset_type, i.ticker, i.units, i.invested_amount, i.current_value, i.include_in_wedding, i.notes, COALESCE(u.display_name, u.username) AS owner
        FROM investments i
        LEFT JOIN users u ON i.user_id = u.id
        ORDER BY i.current_value DESC
      `),
      db.query('SELECT stage, category, title, assigned_to, due_date, is_completed, notes FROM wedding_tasks ORDER BY stage ASC, id ASC'),
      db.query('SELECT name, category, event_phase, status, total_price, paid_amount, due_date, contact_info, notes FROM wedding_vendors ORDER BY id DESC'),
      db.query('SELECT name, side, pax, invitation_status, notes FROM wedding_guests ORDER BY side ASC, name ASC'),
      db.query('SELECT event_phase, recipient, section, item_name, category, brand, quantity, estimated_price, actual_price, status, purchase_type, link, notes FROM wedding_seserahan ORDER BY event_phase ASC, recipient ASC, section ASC, id ASC'),
      db.query('SELECT note_type, event_phase, meeting_date, topic, attendees, location, decisions, content FROM wedding_notes ORDER BY is_pinned DESC, COALESCE(meeting_date, \'\') DESC, id DESC'),
      db.query('SELECT event_phase, category, item_name, planned_amount, notes FROM wedding_budget_items ORDER BY event_phase ASC, sort_order ASC, id ASC'),
      db.query('SELECT event_phase, start_time, end_time, title, pic, location, notes FROM wedding_rundown ORDER BY event_phase ASC, start_time ASC, id ASC')
    ]);

    const sheets = [
      {
        name: 'Weekly Summary',
        columns: [
          { header: 'Section', key: 'section', width: 22 },
          { header: 'Metric', key: 'metric', width: 32 },
          { header: 'Value / Amount', key: 'value', width: 24, type: 'currency' },
          { header: 'Notes / Details', key: 'detail', width: 38 }
        ],
        rows: [
          { section: 'Report Period', metric: 'Date Range', value: '', detail: `${weekly.period.start} to ${weekly.period.end}`, _highlight: true },
          { section: 'Daily Finance (7d)', metric: 'Weekly Income', value: weekly.dailyFinance.income, detail: `${weekly.dailyFinance.entryCount} transactions recorded` },
          { section: 'Daily Finance (7d)', metric: 'Weekly Expense', value: weekly.dailyFinance.expense, detail: `${weekly.dailyFinance.expenseChangePct >= 0 ? '+' : ''}${weekly.dailyFinance.expenseChangePct}% vs previous week` },
          { section: 'Daily Finance (7d)', metric: 'Weekly Net Savings', value: weekly.dailyFinance.net, detail: `Savings rate: ${weekly.dailyFinance.savingsRatePct}%` },
          { section: 'Wedding & Lamaran', metric: 'Weekly Deposits', value: weekly.weddingFinance.weekDeposits, detail: 'Dedicated wedding ledger' },
          { section: 'Wedding & Lamaran', metric: 'Weekly Expenses', value: weekly.weddingFinance.weekExpenses, detail: 'Lamaran + Wedding spending' },
          { section: 'Wedding & Lamaran', metric: 'Combined Wedding Fund', value: weekly.weddingFinance.combinedFund, detail: `${weekly.weddingFinance.progressPct}% of target`, _highlight: true },
          { section: 'Wedding & Lamaran', metric: 'Total Combined Target', value: weekly.weddingFinance.totalTarget, detail: `Lamaran Rp ${weekly.weddingFinance.lamaranBudget.toLocaleString('id-ID')} + Wedding Rp ${weekly.weddingFinance.weddingBudget.toLocaleString('id-ID')}` },
          { section: 'Wedding & Lamaran', metric: 'Remaining Gap', value: weekly.weddingFinance.remainingGap, detail: weekly.progress.weddingDate ? `Wedding Date: ${weekly.progress.weddingDate}` : 'Wedding date not set' },
          { section: 'Investments Vault', metric: 'Total Portfolio Value', value: weekly.investments.totalValue, detail: `Return: ${weekly.investments.gainPct >= 0 ? '+' : ''}${weekly.investments.gainPct}% (${weekly.investments.pocketCount} pockets)` },
          { section: 'Investments Vault', metric: 'Allocated to Wedding', value: weekly.investments.weddingAllocated, detail: 'Auto-synced into Wedding Fund' },
          { section: 'Progress', metric: 'Checklist Completed', value: '', detail: `${weekly.progress.tasksDone}/${weekly.progress.tasksTotal} (${weekly.progress.tasksPct}%) · +${weekly.progress.tasksCompletedThisWeekCount} this week` },
          { section: 'Progress', metric: 'Vendors Paid / Committed', value: weekly.progress.vendorsPaid, detail: `Committed: Rp ${weekly.progress.vendorsCommitted.toLocaleString('id-ID')} (${weekly.progress.vendorsCount} vendors)` },
          { section: 'Progress', metric: 'Seserahan Ready', value: '', detail: `${weekly.progress.seserahanReady}/${weekly.progress.seserahanTotal} bought or wrapped` }
        ]
      },
      {
        name: 'Daily Finance',
        columns: [
          { header: 'Date', key: 'date', width: 14 },
          { header: 'Type', key: 'type', width: 12 },
          { header: 'Category', key: 'category', width: 20 },
          { header: 'Amount (Rp)', key: 'amount', width: 20, type: 'currency' },
          { header: 'Split', key: 'split_type', width: 12 },
          { header: 'Recorded By', key: 'by_user', width: 16 },
          { header: 'Note', key: 'note', width: 34 }
        ],
        rows: dailyFinRes.rows.map((r) => ({ ...r, amount: Number(r.amount || 0) }))
      },
      {
        name: 'Wedding & Lamaran Budget',
        columns: [
          { header: 'Date', key: 'date', width: 14 },
          { header: 'Phase', key: 'event_phase', width: 14 },
          { header: 'Type', key: 'type', width: 12 },
          { header: 'Category', key: 'category', width: 22 },
          { header: 'Amount (Rp)', key: 'amount', width: 20, type: 'currency' },
          { header: 'By', key: 'by_user', width: 16 },
          { header: 'Note', key: 'note', width: 34 }
        ],
        rows: wedTxRes.rows.map((r) => ({ ...r, amount: Number(r.amount || 0) }))
      },
      {
        name: 'Budget Breakdown',
        columns: [
          { header: 'Phase', key: 'event_phase', width: 14 },
          { header: 'Category', key: 'category', width: 20 },
          { header: 'Item', key: 'item_name', width: 32 },
          { header: 'Planned Budget (Rp)', key: 'planned_amount', width: 22, type: 'currency' },
          { header: 'Notes', key: 'notes', width: 30 }
        ],
        rows: budgetItemsRes.rows.map((r) => ({ ...r, planned_amount: Number(r.planned_amount || 0) }))
      },
      {
        name: 'Investments',
        columns: [
          { header: 'Platform', key: 'platform', width: 16 },
          { header: 'Pocket Name', key: 'name', width: 24 },
          { header: 'Type', key: 'asset_type', width: 14 },
          { header: 'Modal (Rp)', key: 'invested_amount', width: 20, type: 'currency' },
          { header: 'Current Value (Rp)', key: 'current_value', width: 20, type: 'currency' },
          { header: 'For Wedding?', key: 'for_wedding', width: 14 },
          { header: 'Owner', key: 'owner', width: 14 },
          { header: 'Notes', key: 'notes', width: 28 }
        ],
        rows: invRes.rows.map((r) => ({
          ...r,
          invested_amount: Number(r.invested_amount || 0),
          current_value: Number(r.current_value || 0),
          for_wedding: r.include_in_wedding ? 'Yes' : 'No'
        }))
      },
      {
        name: 'Wedding Checklist',
        columns: [
          { header: 'Stage', key: 'stage', width: 14 },
          { header: 'Category', key: 'category', width: 16 },
          { header: 'Task', key: 'title', width: 36 },
          { header: 'Assigned To', key: 'assigned_to', width: 16 },
          { header: 'Due Date', key: 'due_date', width: 14 },
          { header: 'Status', key: 'status', width: 14 },
          { header: 'Notes', key: 'notes', width: 30 }
        ],
        rows: tasksRes.rows.map((r) => ({ ...r, status: r.is_completed ? 'Done' : 'Pending' }))
      },
      {
        name: 'Vendors',
        columns: [
          { header: 'Vendor Name', key: 'name', width: 26 },
          { header: 'Category', key: 'category', width: 16 },
          { header: 'Phase', key: 'event_phase', width: 12 },
          { header: 'Status', key: 'status', width: 14 },
          { header: 'Total Price (Rp)', key: 'total_price', width: 20, type: 'currency' },
          { header: 'Paid (Rp)', key: 'paid_amount', width: 20, type: 'currency' },
          { header: 'Remaining (Rp)', key: 'remaining', width: 20, type: 'currency' },
          { header: 'Due Date', key: 'due_date', width: 14 },
          { header: 'Contact', key: 'contact_info', width: 22 }
        ],
        rows: vendorsRes.rows.map((r) => ({
          ...r,
          total_price: Number(r.total_price || 0),
          paid_amount: Number(r.paid_amount || 0),
          remaining: Math.max(0, Number(r.total_price || 0) - Number(r.paid_amount || 0))
        }))
      },
      {
        name: 'Guest List',
        columns: [
          { header: 'Guest / Family Name', key: 'name', width: 28 },
          { header: 'Side', key: 'side', width: 14 },
          { header: 'Pax', key: 'pax', width: 10, type: 'number' },
          { header: 'RSVP Status', key: 'invitation_status', width: 16 },
          { header: 'Notes', key: 'notes', width: 30 }
        ],
        rows: guestsRes.rows.map((r) => ({ ...r, pax: Number(r.pax || 1) }))
      },
      {
        name: 'Seserahan',
        columns: [
          { header: 'Phase', key: 'event_phase', width: 12 },
          { header: 'For (Wanita/Pria)', key: 'recipient_label', width: 16 },
          { header: 'Kategori / Section', key: 'section', width: 22 },
          { header: 'Detail Item', key: 'item_name', width: 28 },
          { header: 'Status', key: 'status', width: 12 },
          { header: 'Brand', key: 'brand', width: 18 },
          { header: 'Qty', key: 'quantity', width: 8, type: 'number' },
          { header: 'Budget (Rp)', key: 'estimated_price', width: 18, type: 'currency' },
          { header: 'Realisasi (Rp)', key: 'actual_price', width: 18, type: 'currency' },
          { header: 'Selisih / Hemat (Rp)', key: 'variance', width: 18, type: 'currency' },
          { header: 'Channel / Link', key: 'channel_link', width: 34 },
          { header: 'Remark', key: 'notes', width: 26 }
        ],
        rows: seserahanRes.rows.map((r) => {
          const est = Number(r.estimated_price || 0);
          const act = Number(r.actual_price || 0);
          const rec = r.recipient === 'groom' ? 'Pria' : r.recipient === 'shared' ? 'Bersama' : 'Wanita';
          return {
            ...r,
            event_phase: r.event_phase || 'lamaran',
            recipient_label: rec,
            section: r.section || r.category || 'Seserahan',
            brand: r.brand || '',
            quantity: Number(r.quantity || 1),
            estimated_price: est,
            actual_price: act,
            variance: act > 0 ? est - act : 0,
            channel_link: r.purchase_type === 'offline' ? 'Offline' : (r.link || '')
          };
        })
      },
      {
        name: 'Meetings & MoM',
        columns: [
          { header: 'Type', key: 'note_type', width: 14 },
          { header: 'Phase', key: 'event_phase', width: 12 },
          { header: 'Date', key: 'meeting_date', width: 14 },
          { header: 'Topic', key: 'topic', width: 30 },
          { header: 'Attendees', key: 'attendees', width: 24 },
          { header: 'Location', key: 'location', width: 20 },
          { header: 'Final Decisions', key: 'decisions', width: 40 },
          { header: 'Notes', key: 'content', width: 42 }
        ],
        rows: notesRes.rows
      },
      {
        name: 'Event Rundown',
        columns: [
          { header: 'Phase', key: 'event_phase', width: 14 },
          { header: 'Start', key: 'start_time', width: 10 },
          { header: 'End', key: 'end_time', width: 10 },
          { header: 'Activity', key: 'title', width: 36 },
          { header: 'PIC', key: 'pic', width: 22 },
          { header: 'Location', key: 'location', width: 20 },
          { header: 'Notes', key: 'notes', width: 32 }
        ],
        rows: rundownRes.rows
      }
    ];

    const buffer = buildWorkbookBuffer(sheets);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="OurSpace-Report-${today}.xlsx"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  } catch (err) {
    console.error('Excel live export error:', err);
    res.status(500).json({ error: 'Could not generate Excel report' });
  }
});

// ── 3. Excel (.xlsx) Blank Fillable Template (Wedding + Finance + Investments + Meetings) ──

router.get('/export/template', async (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const sheets = [
      {
        name: 'Guide',
        columns: [
          { header: 'Sheet Name', key: 'sheet', width: 26 },
          { header: 'Purpose', key: 'purpose', width: 48 },
          { header: 'Tips', key: 'tips', width: 42 }
        ],
        rows: [
          { sheet: 'Daily Finance', purpose: 'Track monthly couple income & everyday expenses', tips: 'Use YYYY-MM-DD dates; split = shared or personal', _highlight: true },
          { sheet: 'Wedding & Lamaran Budget', purpose: 'Separate budget tracker strictly for Lamaran & Wedding', tips: 'phase = lamaran or wedding; type = income or expense' },
          { sheet: 'Investments', purpose: 'Track Bibit, Bareksa, Gold, Deposito & Stocks', tips: 'Mark For Wedding = Yes for wedding-allocated funds' },
          { sheet: 'Vendors & Seserahan', purpose: 'Compare quotes, DP payments, and seserahan items', tips: 'Update Paid amount each time you pay a DP or installment' },
          { sheet: 'Guest List', purpose: 'Track invitations per side & total catering pax', tips: 'side = groom, bride, mutual, family, or work' },
          { sheet: 'Meetings (MoM)', purpose: 'Record family & vendor meeting decisions offline', tips: 'Paste into Our Space AI Summarizer anytime' }
        ]
      },
      {
        name: 'Daily Finance',
        columns: [
          { header: 'Date (YYYY-MM-DD)', key: 'date', width: 18 },
          { header: 'Type (income/expense)', key: 'type', width: 20 },
          { header: 'Category', key: 'category', width: 20 },
          { header: 'Amount (Rp)', key: 'amount', width: 20, type: 'currency' },
          { header: 'Split (shared/personal)', key: 'split', width: 22 },
          { header: 'Note', key: 'note', width: 34 }
        ],
        rows: [
          { date: today, type: 'income', category: 'Salary', amount: 10000000, split: 'shared', note: '[Example] Monthly salary' },
          { date: today, type: 'expense', category: 'Food', amount: 150000, split: 'shared', note: '[Example] Dinner together' }
        ]
      },
      {
        name: 'Wedding & Lamaran Budget',
        columns: [
          { header: 'Date (YYYY-MM-DD)', key: 'date', width: 18 },
          { header: 'Phase (lamaran/wedding)', key: 'phase', width: 22 },
          { header: 'Type (income/expense)', key: 'type', width: 20 },
          { header: 'Category', key: 'category', width: 22 },
          { header: 'Amount (Rp)', key: 'amount', width: 20, type: 'currency' },
          { header: 'Note', key: 'note', width: 34 }
        ],
        rows: [
          { date: today, phase: 'lamaran', type: 'income', category: 'Setoran Hafi', amount: 3500000, note: '[Example] Monthly wedding saving' },
          { date: today, phase: 'lamaran', type: 'expense', category: 'Cincin', amount: 5000000, note: '[Example] Engagement rings' }
        ]
      },
      {
        name: 'Investments',
        columns: [
          { header: 'Platform (Bibit/Bareksa)', key: 'platform', width: 22 },
          { header: 'Pocket Name', key: 'name', width: 24 },
          { header: 'Asset Type', key: 'type', width: 16 },
          { header: 'Modal (Rp)', key: 'modal', width: 20, type: 'currency' },
          { header: 'Current Value (Rp)', key: 'value', width: 20, type: 'currency' },
          { header: 'For Wedding (Yes/No)', key: 'wedding', width: 20 }
        ],
        rows: [
          { platform: 'Bibit', name: '[Example] Dana Nikah RDPU', type: 'mutual_fund', modal: 15000000, value: 15750000, wedding: 'Yes' }
        ]
      },
      {
        name: 'Vendors & Seserahan',
        columns: [
          { header: 'Vendor / Item Name', key: 'name', width: 28 },
          { header: 'Category', key: 'category', width: 18 },
          { header: 'Phase', key: 'phase', width: 14 },
          { header: 'Total Price (Rp)', key: 'total', width: 20, type: 'currency' },
          { header: 'Paid / DP (Rp)', key: 'paid', width: 20, type: 'currency' },
          { header: 'Status', key: 'status', width: 14 },
          { header: 'Contact / Notes', key: 'notes', width: 30 }
        ],
        rows: [
          { name: '[Example] Gedung & Catering', category: 'Venue', phase: 'wedding', total: 45000000, paid: 5000000, status: 'dp_paid', notes: 'WA: 0812-xxxx' }
        ]
      },
      {
        name: 'Guest List',
        columns: [
          { header: 'Guest / Family Name', key: 'name', width: 28 },
          { header: 'Side (groom/bride/mutual)', key: 'side', width: 24 },
          { header: 'Pax', key: 'pax', width: 10, type: 'number' },
          { header: 'Status (planned/confirmed)', key: 'status', width: 24 },
          { header: 'Notes', key: 'notes', width: 28 }
        ],
        rows: [
          { name: '[Example] Keluarga Besar', side: 'family', pax: 4, status: 'planned', notes: 'VIP table' }
        ]
      },
      {
        name: 'Meetings (MoM)',
        columns: [
          { header: 'Date (YYYY-MM-DD)', key: 'date', width: 18 },
          { header: 'Meeting Topic', key: 'topic', width: 28 },
          { header: 'Attendees', key: 'attendees', width: 24 },
          { header: 'Final Decisions', key: 'decisions', width: 38 },
          { header: 'Action Items', key: 'actions', width: 36 }
        ],
        rows: [
          { date: today, topic: '[Example] Pertemuan 2 Keluarga', attendees: 'Hafi, Lila, Orang Tua', decisions: 'Sepakat tanggal Lamaran & konsep acara', actions: 'Hubungi vendor catering & dekor' }
        ]
      }
    ];

    const buffer = buildWorkbookBuffer(sheets);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="OurSpace-Wedding-Finance-Template.xlsx"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  } catch (err) {
    console.error('Excel template export error:', err);
    res.status(500).json({ error: 'Could not generate Excel template' });
  }
});

// ── 4. Fail-Safe Backup & Restore Vault ──

router.get('/backup/status', async (req, res) => {
  try {
    const [backups, state] = await Promise.all([listDiskBackups(), Promise.resolve(readSchedulerState())]);
    res.json({
      backups,
      maxRetention: 14,
      scheduler: {
        autoDailyBackup: true,
        lastAutoBackupDate: state.lastAutoBackupDate || null,
        autoSundayWeeklyEmail: true,
        lastWeeklyEmailDate: state.lastWeeklyEmailDate || null
      },
      security: {
        strictCors: true,
        privateAuthenticatedUploads: true,
        rateLimitingActive: true,
        attachmentMimeFilter: true,
        sha256BackupIntegrity: true
      }
    });
  } catch (err) {
    console.error('Backup status error:', err);
    res.status(500).json({ error: 'Could not load backup status' });
  }
});

router.post('/backup/create', backupLimiter, async (req, res) => {
  try {
    const db = getDb();
    const result = await saveRollingDiskBackup(db, 'manual');
    res.status(201).json({ message: 'Fail-safe server snapshot saved!', backup: result });
  } catch (err) {
    console.error('Manual backup error:', err);
    res.status(500).json({ error: 'Could not create backup snapshot' });
  }
});

router.get('/backup/download', async (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    if (req.query.file) {
      const content = await readDiskBackup(String(req.query.file));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${String(req.query.file)}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(content);
    }

    const db = getDb();
    const snapshot = await exportFullDatabaseSnapshot(db);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="OurSpace-Backup-${today}.json"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(JSON.stringify(snapshot, null, 2));
  } catch (err) {
    console.error('Backup download error:', err);
    res.status(400).json({ error: err.message || 'Could not download backup' });
  }
});

router.post('/backup/restore', backupLimiter, async (req, res) => {
  try {
    const db = getDb();
    const snapshot = req.body?.snapshot || req.body;
    const result = await restoreDatabaseSnapshot(db, snapshot);
    res.json({
      message: 'Data restored safely! An automatic pre-restore backup was saved on the server just in case.',
      ...result
    });
  } catch (err) {
    console.error('Backup restore error:', err);
    res.status(400).json({ error: err.message || 'Could not restore backup file' });
  }
});

// ── 5. Soft-Delete / Undo Trash Bin (7-Day Recovery) ──

const {
  listTrash,
  restoreTrashItem,
  deleteTrashItemPermanently,
  emptyTrash
} = require('../services/trashService');

router.get('/trash', async (req, res) => {
  try {
    const db = getDb();
    const items = await listTrash(db);
    res.json({ items, retentionDays: 7 });
  } catch (err) {
    console.error('List trash error:', err);
    res.status(500).json({ error: 'Could not load trash bin' });
  }
});

router.post('/trash/:id/restore', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid trash item id' });
  }
  try {
    const result = await restoreTrashItem(id);
    res.json({ message: 'Item restored successfully!', ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message || 'Could not restore item' });
  }
});

router.delete('/trash/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid trash item id' });
  }
  try {
    const result = await deleteTrashItemPermanently(id);
    res.json({ message: 'Item permanently deleted', ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message || 'Could not permanently delete item' });
  }
});

router.delete('/trash', async (req, res) => {
  try {
    const result = await emptyTrash();
    res.json({ message: 'Trash bin emptied', ...result });
  } catch (err) {
    console.error('Empty trash error:', err);
    res.status(500).json({ error: 'Could not empty trash bin' });
  }
});

module.exports = router;
