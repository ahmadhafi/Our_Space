/**
 * Fail-Safe Data Vault, Rolling Disk Backups, Weekly Progress & Finance Report,
 * and Automated Sunday Email Digest Scheduler.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sendCustomEmail } = require('./emailService');

const backupsDir = process.env.BACKUPS_PATH || path.join(__dirname, '..', '..', 'backups');
const MAX_DISK_BACKUPS = 14;
const STATE_FILE = '.scheduler-state.json';

function ensureBackupsDir() {
  try {
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }
  } catch (err) {
    console.warn('[Backup] Could not create backups dir:', err.message);
  }
}

function formatRp(n) {
  return `Rp ${Math.round(Number(n || 0)).toLocaleString('id-ID')}`;
}

function toIsoDate(d) {
  return d.toISOString().split('T')[0];
}

function getWibDate(date = new Date()) {
  // Indonesia WIB = UTC+7
  return new Date(date.getTime() + 7 * 60 * 60 * 1000);
}

/**
 * Export full couple data snapshot from PostgreSQL (excludes password_hash & refresh_tokens for security)
 */
async function exportFullDatabaseSnapshot(db) {
  const safeQuery = async (sql) => {
    try {
      const { rows } = await db.query(sql);
      return rows;
    } catch (err) {
      console.warn('[Backup] Table skip:', err.message);
      return [];
    }
  };

  const tables = {
    users: await safeQuery(
      'SELECT id, username, email, display_name, avatar, bio, link, theme_preset, accent_color, bg_color, split_ratio_percent, is_admin, join_date, mood_emoji, mood_text, mood_updated_at FROM users ORDER BY id ASC'
    ),
    finance_entries: await safeQuery('SELECT * FROM finance_entries ORDER BY id ASC'),
    finance_budgets: await safeQuery('SELECT * FROM finance_budgets ORDER BY id ASC'),
    finance_goals: await safeQuery('SELECT * FROM finance_goals ORDER BY id ASC'),
    finance_goal_contributions: await safeQuery('SELECT * FROM finance_goal_contributions ORDER BY id ASC'),
    finance_recurring: await safeQuery('SELECT * FROM finance_recurring ORDER BY id ASC'),
    investments: await safeQuery('SELECT * FROM investments ORDER BY id ASC'),
    wedding_settings: await safeQuery('SELECT * FROM wedding_settings ORDER BY id ASC'),
    wedding_budget_items: await safeQuery('SELECT * FROM wedding_budget_items ORDER BY id ASC'),
    wedding_transactions: await safeQuery('SELECT * FROM wedding_transactions ORDER BY id ASC'),
    wedding_seserahan_sections: await safeQuery('SELECT * FROM wedding_seserahan_sections ORDER BY id ASC'),
    wedding_seserahan: await safeQuery('SELECT * FROM wedding_seserahan ORDER BY id ASC'),
    wedding_tasks: await safeQuery('SELECT * FROM wedding_tasks ORDER BY id ASC'),
    wedding_vendors: await safeQuery('SELECT * FROM wedding_vendors ORDER BY id ASC'),
    wedding_guests: await safeQuery('SELECT * FROM wedding_guests ORDER BY id ASC'),
    wedding_notes: await safeQuery('SELECT * FROM wedding_notes ORDER BY id ASC'),
    wedding_moodboard: await safeQuery('SELECT * FROM wedding_moodboard ORDER BY id ASC'),
    wedding_rundown: await safeQuery('SELECT * FROM wedding_rundown ORDER BY id ASC'),
    wedding_documents: await safeQuery('SELECT * FROM wedding_documents ORDER BY id ASC'),
    couple_events: await safeQuery('SELECT * FROM couple_events ORDER BY id ASC'),
    time_capsules: await safeQuery('SELECT * FROM time_capsules ORDER BY id ASC'),
    chat_stickers: await safeQuery('SELECT * FROM chat_stickers ORDER BY id ASC'),
    daily_mood_logs: await safeQuery('SELECT * FROM daily_mood_logs ORDER BY id ASC'),
    posts: await safeQuery('SELECT * FROM posts ORDER BY id ASC'),
    post_media: await safeQuery('SELECT * FROM post_media ORDER BY id ASC'),
    comments: await safeQuery('SELECT * FROM comments ORDER BY id ASC'),
    likes: await safeQuery('SELECT * FROM likes ORDER BY id ASC'),
    post_bookmarks: await safeQuery('SELECT * FROM post_bookmarks ORDER BY id ASC'),
    messages: await safeQuery('SELECT * FROM messages ORDER BY id ASC')
  };

  const counts = {};
  for (const [key, rows] of Object.entries(tables)) {
    counts[key] = rows.length;
  }

  const dataJson = JSON.stringify(tables);
  const checksum = crypto.createHash('sha256').update(dataJson).digest('hex');

  return {
    app: 'Our Space',
    schemaVersion: 2,
    createdAt: new Date().toISOString(),
    checksum,
    counts,
    tables
  };
}

/**
 * Save a rolling JSON snapshot to persistent disk (keeps last MAX_DISK_BACKUPS files)
 */
async function saveRollingDiskBackup(db, reason = 'auto') {
  ensureBackupsDir();
  const snapshot = await exportFullDatabaseSnapshot(db);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const safeReason = String(reason || 'auto').replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || 'auto';
  const filename = `ourspace-backup-${stamp}-${safeReason}.json`;
  const targetPath = path.resolve(backupsDir, filename);

  await fs.promises.writeFile(targetPath, JSON.stringify(snapshot, null, 2), 'utf8');

  // Prune oldest snapshots beyond retention limit
  try {
    const files = (await fs.promises.readdir(backupsDir))
      .filter((f) => f.startsWith('ourspace-backup-') && f.endsWith('.json'))
      .sort()
      .reverse();
    for (const stale of files.slice(MAX_DISK_BACKUPS)) {
      await fs.promises.unlink(path.resolve(backupsDir, stale)).catch(() => {});
    }
  } catch {
    // non-fatal
  }

  const stat = await fs.promises.stat(targetPath);
  return {
    filename,
    sizeBytes: stat.size,
    createdAt: snapshot.createdAt,
    reason: safeReason,
    counts: snapshot.counts,
    checksum: snapshot.checksum
  };
}

async function listDiskBackups() {
  ensureBackupsDir();
  try {
    const names = (await fs.promises.readdir(backupsDir))
      .filter((f) => f.startsWith('ourspace-backup-') && f.endsWith('.json'))
      .sort()
      .reverse();

    const list = [];
    for (const filename of names) {
      const fullPath = path.resolve(backupsDir, filename);
      const stat = await fs.promises.stat(fullPath).catch(() => null);
      if (!stat) continue;
      const match = filename.match(/^ourspace-backup-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})-([^.]+)\.json$/);
      list.push({
        filename,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        reason: match ? match[2] : 'auto'
      });
    }
    return list;
  } catch {
    return [];
  }
}

async function readDiskBackup(filename) {
  if (!/^ourspace-backup-[A-Za-z0-9_-]+\.json$/.test(String(filename || ''))) {
    throw new Error('Invalid backup filename');
  }
  const baseDir = path.resolve(backupsDir);
  const fullPath = path.resolve(baseDir, filename);
  if (!fullPath.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid backup path');
  }
  if (!fs.existsSync(fullPath)) {
    throw new Error('Backup file not found');
  }
  return fs.promises.readFile(fullPath, 'utf8');
}

/**
 * Safely restore a backup snapshot inside a PostgreSQL transaction.
 * Always creates an automatic pre-restore disk backup first so nothing can be lost.
 * Restores Finance, Investments, Wedding (Settings, Budget, Checklist, Vendors, Guests, Seserahan, Notes/MoM)
 * without touching user passwords or active login sessions.
 */
async function restoreDatabaseSnapshot(db, snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.tables) {
    throw new Error('Invalid backup file format (missing tables payload)');
  }

  // Verify SHA-256 integrity checksum if present
  if (snapshot.checksum) {
    const expected = crypto.createHash('sha256').update(JSON.stringify(snapshot.tables)).digest('hex');
    if (expected !== snapshot.checksum) {
      throw new Error('Backup file integrity check failed (checksum mismatch). File may be corrupted or modified.');
    }
  }

  // Always take an automatic pre-restore safety snapshot first!
  const safetyBackup = await saveRollingDiskBackup(db, 'pre-restore');

  // Resolve valid existing user IDs to guarantee foreign-key safety
  const { rows: existingUsers } = await db.query('SELECT id FROM users ORDER BY id ASC');
  if (existingUsers.length === 0) {
    throw new Error('No users found in database');
  }
  const validUserIds = new Set(existingUsers.map((u) => Number(u.id)));
  const fallbackUserId = Number(existingUsers[0].id);
  const mapUserId = (id) => (id && validUserIds.has(Number(id)) ? Number(id) : fallbackUserId);

  const t = snapshot.tables;
  const restoredCounts = {};

  // Use a dedicated client for a true atomic transaction
  const client = await db.connect();
  try {
    await client.query('BEGIN');

    // Clear restorable domain tables in dependency-safe order
    await client.query('DELETE FROM wedding_transactions');
    await client.query('DELETE FROM wedding_notes');
    await client.query('DELETE FROM wedding_documents');
    await client.query('DELETE FROM time_capsules');
    await client.query('DELETE FROM chat_stickers');
    await client.query('DELETE FROM daily_mood_logs');
    await client.query('DELETE FROM wedding_tasks');
    await client.query('DELETE FROM wedding_vendors');
    await client.query('DELETE FROM wedding_guests');
    await client.query('DELETE FROM wedding_seserahan');
    await client.query('DELETE FROM wedding_seserahan_sections');
    await client.query('DELETE FROM wedding_budget_items');
    await client.query('DELETE FROM wedding_moodboard');
    await client.query('DELETE FROM wedding_rundown');
    await client.query('DELETE FROM investments');
    await client.query('DELETE FROM finance_goal_contributions');
    await client.query('DELETE FROM finance_goals');
    await client.query('DELETE FROM finance_budgets');
    await client.query('DELETE FROM finance_recurring');
    await client.query('DELETE FROM finance_entries');

    // 1. Finance Entries
    for (const r of t.finance_entries || []) {
      await client.query(
        `INSERT INTO finance_entries (user_id, amount, type, category, note, date, split_type, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [mapUserId(r.user_id), Number(r.amount || 0), r.type, r.category, r.note || '', r.date, r.split_type || 'shared', r.created_at || new Date().toISOString()]
      );
    }
    restoredCounts.finance_entries = (t.finance_entries || []).length;

    // 2. Finance Budgets
    for (const r of t.finance_budgets || []) {
      await client.query(
        `INSERT INTO finance_budgets (month, amount, category, type, user_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [r.month, Number(r.amount || 0), r.category || '', r.type || 'shared', r.user_id ? mapUserId(r.user_id) : null]
      );
    }
    restoredCounts.finance_budgets = (t.finance_budgets || []).length;

    // 3. Finance Goals + Contributions (track old->new goal IDs)
    const goalIdMap = new Map();
    for (const r of t.finance_goals || []) {
      const { rows } = await client.query(
        `INSERT INTO finance_goals (title, target_amount, current_amount, deadline, type, user_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [r.title, Number(r.target_amount || 0), Number(r.current_amount || 0), r.deadline || null, r.type || 'shared', r.user_id ? mapUserId(r.user_id) : null, r.created_at || new Date().toISOString(), r.updated_at || new Date().toISOString()]
      );
      goalIdMap.set(Number(r.id), Number(rows[0].id));
    }
    restoredCounts.finance_goals = (t.finance_goals || []).length;

    for (const r of t.finance_goal_contributions || []) {
      const newGoalId = goalIdMap.get(Number(r.goal_id));
      if (!newGoalId) continue;
      await client.query(
        `INSERT INTO finance_goal_contributions (goal_id, user_id, amount, instrument, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [newGoalId, mapUserId(r.user_id), Number(r.amount || 0), r.instrument || 'Cash', r.created_at || new Date().toISOString()]
      );
    }

    // 4. Finance Recurring Bills
    for (const r of t.finance_recurring || []) {
      await client.query(
        `INSERT INTO finance_recurring (user_id, title, amount, type, category, split_type, day_of_month, last_recorded_month)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [mapUserId(r.user_id), r.title, Number(r.amount || 0), r.type || 'expense', r.category || 'Bills', r.split_type || 'shared', Number(r.day_of_month || 1), r.last_recorded_month || null]
      );
    }
    restoredCounts.finance_recurring = (t.finance_recurring || []).length;

    // 5. Investments
    for (const r of t.investments || []) {
      await client.query(
        `INSERT INTO investments (user_id, platform, name, asset_type, ticker, units, invested_amount, current_value, include_in_wedding, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [mapUserId(r.user_id), r.platform || 'Bibit', r.name, r.asset_type || 'mutual_fund', r.ticker || null, Number(r.units || 0), Number(r.invested_amount || 0), Number(r.current_value || 0), Boolean(r.include_in_wedding), r.notes || '']
      );
    }
    restoredCounts.investments = (t.investments || []).length;

    // 6. Wedding Settings
    if (Array.isArray(t.wedding_settings) && t.wedding_settings.length > 0) {
      const s = t.wedding_settings[0];
      const newLinkedGoal = s.linked_goal_id ? (goalIdMap.get(Number(s.linked_goal_id)) || null) : null;
      const { rows: existingSettings } = await client.query('SELECT id FROM wedding_settings LIMIT 1');
      if (existingSettings.length > 0) {
        await client.query(
          `UPDATE wedding_settings
           SET title = $1, wedding_date = $2, engagement_date = $3, lamaran_budget = $4,
               target_budget = $5, lamaran_budget_mode = $6, wedding_budget_mode = $7,
               linked_goal_id = $8, catering_cost_per_pax = $9, notes = $10, updated_at = NOW()
           WHERE id = $11`,
          [
            s.title || 'Our Wedding', s.wedding_date || null, s.engagement_date || null,
            Number(s.lamaran_budget || 0), Number(s.target_budget || 0),
            s.lamaran_budget_mode || 'manual', s.wedding_budget_mode || 'manual',
            newLinkedGoal, Number(s.catering_cost_per_pax || 0), s.notes || '', existingSettings[0].id
          ]
        );
      } else {
        await client.query(
          `INSERT INTO wedding_settings (title, wedding_date, engagement_date, lamaran_budget, target_budget, lamaran_budget_mode, wedding_budget_mode, linked_goal_id, catering_cost_per_pax, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            s.title || 'Our Wedding', s.wedding_date || null, s.engagement_date || null,
            Number(s.lamaran_budget || 0), Number(s.target_budget || 0),
            s.lamaran_budget_mode || 'manual', s.wedding_budget_mode || 'manual',
            newLinkedGoal, Number(s.catering_cost_per_pax || 0), s.notes || ''
          ]
        );
      }
    }

    // 6b. Wedding Budget Breakdown Items
    for (const r of t.wedding_budget_items || []) {
      await client.query(
        `INSERT INTO wedding_budget_items (event_phase, category, item_name, planned_amount, notes, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [r.event_phase === 'lamaran' ? 'lamaran' : 'wedding', r.category || 'Other', r.item_name, Number(r.planned_amount || 0), r.notes || '', Number(r.sort_order || 0)]
      );
    }
    restoredCounts.wedding_budget_items = (t.wedding_budget_items || []).length;

    // 7. Wedding Vendors (track old->new vendor IDs)
    const vendorIdMap = new Map();
    for (const r of t.wedding_vendors || []) {
      const { rows } = await client.query(
        `INSERT INTO wedding_vendors (name, category, event_phase, status, total_price, paid_amount, pax_included, rating, due_date, contact_info, link, pros, cons, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
        [
          r.name, r.category || 'Other', r.event_phase || 'wedding', r.status || 'shortlist',
          Number(r.total_price || 0), Number(r.paid_amount || 0), Number(r.pax_included || 0), Number(r.rating || 0),
          r.due_date || null, r.contact_info || '', r.link || '', r.pros || '', r.cons || '', r.notes || ''
        ]
      );
      vendorIdMap.set(Number(r.id), Number(rows[0].id));
    }
    restoredCounts.wedding_vendors = (t.wedding_vendors || []).length;

    // 8. Wedding Transactions
    for (const r of t.wedding_transactions || []) {
      await client.query(
        `INSERT INTO wedding_transactions (user_id, type, event_phase, category, amount, date, note, vendor_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [mapUserId(r.user_id), r.type, r.event_phase || 'wedding', r.category || 'Other', Number(r.amount || 0), r.date, r.note || '', r.vendor_id ? (vendorIdMap.get(Number(r.vendor_id)) || null) : null]
      );
    }
    restoredCounts.wedding_transactions = (t.wedding_transactions || []).length;

    // 9. Wedding Tasks
    for (const r of t.wedding_tasks || []) {
      await client.query(
        `INSERT INTO wedding_tasks (title, stage, category, assigned_to, due_date, is_completed, completed_by, completed_at, notes, link)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [r.title, r.stage || '6-3m', r.category || 'Other', r.assigned_to || 'together', r.due_date || null, Boolean(r.is_completed), r.completed_by ? mapUserId(r.completed_by) : null, r.completed_at || null, r.notes || '', r.link || '']
      );
    }
    restoredCounts.wedding_tasks = (t.wedding_tasks || []).length;

    // 10. Wedding Guests
    for (const r of t.wedding_guests || []) {
      await client.query(
        `INSERT INTO wedding_guests (name, side, pax, invitation_status, notes)
         VALUES ($1, $2, $3, $4, $5)`,
        [r.name, r.side || 'mutual', Number(r.pax || 1), r.invitation_status || 'planned', r.notes || '']
      );
    }
    restoredCounts.wedding_guests = (t.wedding_guests || []).length;

    // 11. Wedding Seserahan Sections & Items
    for (const s of t.wedding_seserahan_sections || []) {
      const rec = ['bride', 'groom', 'shared'].includes(s.recipient) ? s.recipient : 'bride';
      await client.query(
        `INSERT INTO wedding_seserahan_sections (event_phase, recipient, name, sort_order)
         VALUES ($1, $2, $3, $4) ON CONFLICT (event_phase, recipient, name) DO NOTHING`,
        [s.event_phase === 'wedding' ? 'wedding' : 'lamaran', rec, s.name, Number(s.sort_order || 0)]
      );
    }
    for (const r of t.wedding_seserahan || []) {
      const phase = r.event_phase === 'wedding' ? 'wedding' : 'lamaran';
      const rec = ['bride', 'groom', 'shared'].includes(r.recipient) ? r.recipient : 'bride';
      const sec = r.section || r.category || 'Seserahan';
      const pType = r.purchase_type === 'offline' ? 'offline' : 'online';
      await client.query(
        `INSERT INTO wedding_seserahan (event_phase, recipient, section, item_name, category, brand, quantity, estimated_price, actual_price, status, purchase_type, link, photo_url, notes, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [phase, rec, sec, r.item_name, r.category || sec, r.brand || '', Number(r.quantity || 1), Number(r.estimated_price || 0), Number(r.actual_price || 0), r.status || 'planned', pType, r.link || '', r.photo_url || '', r.notes || '', Number(r.sort_order || 0)]
      );
    }
    restoredCounts.wedding_seserahan = (t.wedding_seserahan || []).length;

    // 12. Wedding Notes & Meetings (MoM)
    for (const r of t.wedding_notes || []) {
      await client.query(
        `INSERT INTO wedding_notes (topic, category, note_type, event_phase, meeting_date, location, attendees, content, decisions, action_items, vendor_id, attachments, is_pinned, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12::jsonb, $13, $14)`,
        [
          r.topic,
          r.category || 'General',
          r.note_type || 'agreement',
          r.event_phase || 'wedding',
          r.meeting_date || null,
          r.location || '',
          r.attendees || '',
          r.content || '',
          r.decisions || '',
          JSON.stringify(Array.isArray(r.action_items) ? r.action_items : []),
          r.vendor_id ? (vendorIdMap.get(Number(r.vendor_id)) || null) : null,
          JSON.stringify(Array.isArray(r.attachments) ? r.attachments : []),
          Boolean(r.is_pinned),
          r.updated_by ? mapUserId(r.updated_by) : fallbackUserId
        ]
      );
    }
    restoredCounts.wedding_notes = (t.wedding_notes || []).length;

    // 13. Wedding Moodboard
    for (const r of t.wedding_moodboard || []) {
      await client.query(
        `INSERT INTO wedding_moodboard (event_phase, category, title, image_url, palette_hex, notes, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [r.event_phase === 'lamaran' ? 'lamaran' : 'wedding', r.category || 'Decor', r.title, r.image_url, r.palette_hex || '', r.notes || '', r.uploaded_by ? mapUserId(r.uploaded_by) : fallbackUserId]
      );
    }
    restoredCounts.wedding_moodboard = (t.wedding_moodboard || []).length;

    // 14. Wedding Rundown
    for (const r of t.wedding_rundown || []) {
      const ph = ['lamaran', 'akad', 'resepsi'].includes(r.event_phase) ? r.event_phase : 'lamaran';
      await client.query(
        `INSERT INTO wedding_rundown (event_phase, start_time, end_time, title, pic, location, notes, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [ph, r.start_time, r.end_time || '', r.title, r.pic || 'WO / Keluarga', r.location || '', r.notes || '', Number(r.sort_order || 0)]
      );
    }
    restoredCounts.wedding_rundown = (t.wedding_rundown || []).length;

    // 15. Wedding Documents & KUA Vault
    for (const r of t.wedding_documents || []) {
      const cat = ['kua', 'vendor_contract', 'payment_proof', 'family_doc', 'other'].includes(r.category) ? r.category : 'kua';
      const ph = ['lamaran', 'wedding', 'general'].includes(r.event_phase) ? r.event_phase : 'wedding';
      const st = ['needed', 'in_progress', 'ready'].includes(r.status) ? r.status : 'needed';
      await client.query(
        `INSERT INTO wedding_documents (title, category, event_phase, status, owner, file_path, file_name, file_mime, file_size, vendor_id, due_date, notes, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          r.title,
          cat,
          ph,
          st,
          r.owner || 'together',
          r.file_path || null,
          r.file_name || null,
          r.file_mime || null,
          Number(r.file_size || 0),
          r.vendor_id ? (vendorIdMap.get(Number(r.vendor_id)) || null) : null,
          r.due_date || null,
          r.notes || '',
          r.uploaded_by ? mapUserId(r.uploaded_by) : fallbackUserId
        ]
      );
    }
    restoredCounts.wedding_documents = (t.wedding_documents || []).length;

    // 16. Time Capsules
    for (const r of t.time_capsules || []) {
      await client.query(
        `INSERT INTO time_capsules (title, content, unlock_date, author_id, recipient_id, opened_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          r.title,
          r.content || '',
          r.unlock_date,
          r.author_id ? mapUserId(r.author_id) : fallbackUserId,
          r.recipient_id ? mapUserId(r.recipient_id) : fallbackUserId,
          r.opened_at || null,
          r.created_at || new Date().toISOString()
        ]
      );
    }
    restoredCounts.time_capsules = (t.time_capsules || []).length;

    // 17. Custom Chat Stickers
    for (const r of t.chat_stickers || []) {
      if (!r.file_path) continue;
      await client.query(
        `INSERT INTO chat_stickers (file_path, label, uploaded_by, created_at)
         VALUES ($1, $2, $3, $4)`,
        [
          r.file_path,
          r.label || '',
          r.uploaded_by ? mapUserId(r.uploaded_by) : fallbackUserId,
          r.created_at || new Date().toISOString()
        ]
      );
    }
    restoredCounts.chat_stickers = (t.chat_stickers || []).length;

    // 18. Daily Mood Logs
    for (const r of t.daily_mood_logs || []) {
      if (!r.mood_date || !r.mood_emoji) continue;
      await client.query(
        `INSERT INTO daily_mood_logs (user_id, mood_date, mood_emoji, mood_text, updated_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (user_id, mood_date) DO UPDATE
         SET mood_emoji = EXCLUDED.mood_emoji, mood_text = EXCLUDED.mood_text, updated_at = EXCLUDED.updated_at`,
        [
          mapUserId(r.user_id),
          r.mood_date,
          r.mood_emoji,
          r.mood_text || '',
          r.updated_at || new Date().toISOString()
        ]
      );
    }
    restoredCounts.daily_mood_logs = (t.daily_mood_logs || []).length;

    await client.query('COMMIT');
    return { restoredCounts, safetyBackup: safetyBackup.filename };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Build comprehensive Weekly Progress & Finance Report (Last 7 days vs Previous 7 days)
 */
async function buildWeeklyReportData(db, weekOffset = 0) {
  const offset = Math.max(0, Math.min(52, parseInt(weekOffset, 10) || 0));
  const now = new Date();
  const endDate = new Date(now.getTime() - offset * 7 * 86400000);
  const startDate = new Date(endDate.getTime() - 6 * 86400000);
  const prevEndDate = new Date(startDate.getTime() - 86400000);
  const prevStartDate = new Date(prevEndDate.getTime() - 6 * 86400000);
  const next14Date = new Date(now.getTime() + 14 * 86400000);

  const startStr = toIsoDate(startDate);
  const endStr = toIsoDate(endDate);
  const prevStartStr = toIsoDate(prevStartDate);
  const prevEndStr = toIsoDate(prevEndDate);
  const todayStr = toIsoDate(now);
  const next14Str = toIsoDate(next14Date);

  const [
    curFinanceRes,
    prevFinanceRes,
    investmentsRes,
    goalsRes,
    settingsRes,
    wedTxRes,
    tasksRes,
    vendorsRes,
    seserahanRes,
    notesRes,
    usersRes
  ] = await Promise.all([
    db.query('SELECT * FROM finance_entries WHERE date >= $1 AND date <= $2', [startStr, endStr]),
    db.query('SELECT * FROM finance_entries WHERE date >= $1 AND date <= $2', [prevStartStr, prevEndStr]),
    db.query('SELECT * FROM investments'),
    db.query('SELECT * FROM finance_goals'),
    db.query('SELECT * FROM wedding_settings LIMIT 1'),
    db.query('SELECT * FROM wedding_transactions'),
    db.query('SELECT * FROM wedding_tasks'),
    db.query("SELECT * FROM wedding_vendors WHERE status != 'cancelled'"),
    db.query('SELECT * FROM wedding_seserahan'),
    db.query('SELECT * FROM wedding_notes ORDER BY updated_at DESC'),
    db.query('SELECT id, username, display_name, email FROM users ORDER BY id ASC')
  ]);

  const curEntries = curFinanceRes.rows;
  const prevEntries = prevFinanceRes.rows;

  const dailyIncome = curEntries.filter((e) => e.type === 'income').reduce((s, e) => s + Number(e.amount || 0), 0);
  const dailyExpense = curEntries.filter((e) => e.type === 'expense').reduce((s, e) => s + Number(e.amount || 0), 0);
  const dailyNet = dailyIncome - dailyExpense;
  const savingsRatePct = dailyIncome > 0 ? Math.round((dailyNet / dailyIncome) * 100) : 0;

  const prevExpense = prevEntries.filter((e) => e.type === 'expense').reduce((s, e) => s + Number(e.amount || 0), 0);
  const expenseChangePct = prevExpense > 0 ? Math.round(((dailyExpense - prevExpense) / prevExpense) * 100) : 0;

  const catMap = {};
  curEntries.filter((e) => e.type === 'expense').forEach((e) => {
    catMap[e.category || 'Other'] = (catMap[e.category || 'Other'] || 0) + Number(e.amount || 0);
  });
  const topCategories = Object.entries(catMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, amount]) => ({
      name,
      amount,
      percentage: dailyExpense > 0 ? Math.round((amount / dailyExpense) * 100) : 0
    }));

  // Investments
  const investments = investmentsRes.rows;
  const totalInvValue = investments.reduce((s, i) => s + Number(i.current_value || 0), 0);
  const totalInvCost = investments.reduce((s, i) => s + Number(i.invested_amount || 0), 0);
  const invGain = totalInvValue - totalInvCost;
  const invGainPct = totalInvCost > 0 ? Math.round((invGain / totalInvCost) * 1000) / 10 : 0;
  const weddingInvValue = investments.filter((i) => i.include_in_wedding).reduce((s, i) => s + Number(i.current_value || 0), 0);

  // Wedding & Lamaran Finance + Progress
  const settings = settingsRes.rows[0] || {};
  const lamaranBudget = Number(settings.lamaran_budget || 0);
  const weddingBudget = Number(settings.target_budget || 0);
  const totalTarget = lamaranBudget + weddingBudget;

  const wedTx = wedTxRes.rows;
  const wedWeekIncome = wedTx
    .filter((t) => t.type === 'income' && t.date >= startStr && t.date <= endStr)
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  const wedWeekExpense = wedTx
    .filter((t) => t.type === 'expense' && t.date >= startStr && t.date <= endStr)
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  const wedTotalIncome = wedTx.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount || 0), 0);
  const wedTotalExpense = wedTx.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);

  const linkedGoal = goalsRes.rows.find((g) => g.id === settings.linked_goal_id);
  const goalSaved = linkedGoal ? Number(linkedGoal.current_amount || 0) : 0;
  const combinedWeddingFund = goalSaved + weddingInvValue + wedTotalIncome;
  const weddingProgressPct = totalTarget > 0 ? Math.min(100, Math.round((combinedWeddingFund / totalTarget) * 100)) : 0;

  const daysUntil = (iso) => {
    if (!iso) return null;
    return Math.ceil((new Date(`${iso}T00:00:00`) - now) / 86400000);
  };

  // Checklist & Tasks
  const tasks = tasksRes.rows;
  const tasksCompletedTotal = tasks.filter((t) => t.is_completed).length;
  const tasksCompletedThisWeek = tasks.filter((t) => {
    if (!t.is_completed || !t.completed_at) return false;
    const d = String(t.completed_at).slice(0, 10);
    return d >= startStr && d <= endStr;
  });
  const upcomingDeadlines = tasks
    .filter((t) => !t.is_completed && t.due_date && t.due_date >= todayStr && t.due_date <= next14Str)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .slice(0, 6)
    .map((t) => ({ id: t.id, title: t.title, due_date: t.due_date, stage: t.stage }));

  // Vendors & Seserahan
  const vendors = vendorsRes.rows;
  const vendorsCommitted = vendors.reduce((s, v) => s + Number(v.total_price || 0), 0);
  const vendorsPaid = vendors.reduce((s, v) => s + Number(v.paid_amount || 0), 0);

  const seserahan = seserahanRes.rows;
  const seserahanReady = seserahan.filter((s) => s.status === 'bought' || s.status === 'wrapped').length;

  // Meetings & Decisions this week
  const recentMeetings = notesRes.rows
    .filter((n) => {
      const dt = n.meeting_date || (n.updated_at ? new Date(n.updated_at).toISOString().slice(0, 10) : '');
      return dt >= startStr && dt <= endStr;
    })
    .slice(0, 5)
    .map((n) => ({
      id: n.id,
      topic: n.topic,
      note_type: n.note_type || 'agreement',
      meeting_date: n.meeting_date,
      decisions: n.decisions || ''
    }));

  const diskBackups = await listDiskBackups();

  return {
    period: { start: startStr, end: endStr, prevStart: prevStartStr, prevEnd: prevEndStr },
    generatedAt: now.toISOString(),
    dailyFinance: {
      income: dailyIncome,
      expense: dailyExpense,
      net: dailyNet,
      savingsRatePct,
      prevExpense,
      expenseChangePct,
      entryCount: curEntries.length,
      topCategories
    },
    weddingFinance: {
      weekDeposits: wedWeekIncome,
      weekExpenses: wedWeekExpense,
      totalDeposits: wedTotalIncome,
      totalExpenses: wedTotalExpense,
      combinedFund: combinedWeddingFund,
      lamaranBudget,
      weddingBudget,
      totalTarget,
      remainingGap: Math.max(0, totalTarget - combinedWeddingFund),
      progressPct: weddingProgressPct
    },
    investments: {
      totalValue: totalInvValue,
      totalCost: totalInvCost,
      gain: invGain,
      gainPct: invGainPct,
      weddingAllocated: weddingInvValue,
      pocketCount: investments.length
    },
    progress: {
      lamaranDate: settings.engagement_date || null,
      lamaranDaysRemaining: daysUntil(settings.engagement_date),
      weddingDate: settings.wedding_date || null,
      weddingDaysRemaining: daysUntil(settings.wedding_date),
      tasksCompletedThisWeekCount: tasksCompletedThisWeek.length,
      tasksCompletedThisWeek: tasksCompletedThisWeek.slice(0, 8).map((t) => ({ id: t.id, title: t.title, stage: t.stage })),
      tasksDone: tasksCompletedTotal,
      tasksTotal: tasks.length,
      tasksPct: tasks.length > 0 ? Math.round((tasksCompletedTotal / tasks.length) * 100) : 0,
      vendorsCount: vendors.length,
      vendorsCommitted,
      vendorsPaid,
      seserahanReady,
      seserahanTotal: seserahan.length,
      recentMeetings,
      upcomingDeadlines
    },
    backupHealth: {
      totalDiskSnapshots: diskBackups.length,
      latestBackupAt: diskBackups[0]?.createdAt || null
    },
    recipients: usersRes.rows.filter((u) => u.email).map((u) => ({ username: u.username, display_name: u.display_name, email: u.email }))
  };
}

/**
 * Send HTML Weekly Progress & Finance Report email to all users with an email configured
 */
async function sendWeeklyEmailDigest(db) {
  const report = await buildWeeklyReportData(db, 0);
  if (!report.recipients || report.recipients.length === 0) {
    throw new Error('Belum ada email user yang terdaftar. Tambahkan email di halaman Profile terlebih dahulu.');
  }

  const subject = `[Our Space] Weekly Finance & Wedding Report (${report.period.start} – ${report.period.end})`;
  const text = [
    `Our Space — Weekly Progress & Finance Report (${report.period.start} s/d ${report.period.end})`,
    '',
    `[DAILY FINANCE]`,
    `Income: ${formatRp(report.dailyFinance.income)}`,
    `Expense: ${formatRp(report.dailyFinance.expense)} (${report.dailyFinance.expenseChangePct >= 0 ? '+' : ''}${report.dailyFinance.expenseChangePct}% vs last week)`,
    `Net Savings: ${formatRp(report.dailyFinance.net)} (${report.dailyFinance.savingsRatePct}%)`,
    '',
    `[WEDDING & LAMARAN FUND]`,
    `Deposits This Week: ${formatRp(report.weddingFinance.weekDeposits)}`,
    `Expenses This Week: ${formatRp(report.weddingFinance.weekExpenses)}`,
    `Combined Wedding Fund: ${formatRp(report.weddingFinance.combinedFund)} / ${formatRp(report.weddingFinance.totalTarget)} (${report.weddingFinance.progressPct}%)`,
    '',
    `[INVESTMENTS]`,
    `Total Vault: ${formatRp(report.investments.totalValue)} (${report.investments.gainPct >= 0 ? '+' : ''}${report.investments.gainPct}%)`,
    '',
    `[WEDDING PROGRESS]`,
    `Checklist: ${report.progress.tasksDone}/${report.progress.tasksTotal} (${report.progress.tasksPct}%) · +${report.progress.tasksCompletedThisWeekCount} done this week`,
    `Seserahan: ${report.progress.seserahanReady}/${report.progress.seserahanTotal} ready`,
    `Server Backups Stored: ${report.backupHealth.totalDiskSnapshots} snapshots`,
    '',
    'Open Our Space: https://ourverse.my.id'
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; background: #141219; color: #f4f4f5; border-radius: 20px; border: 1px solid rgba(244,114,182,0.28);">
      <h2 style="margin: 0; color: #f472b6;">Our Space · Weekly Report</h2>
      <p style="margin: 4px 0 18px; font-size: 12px; color: #a1a1aa;">Period: ${report.period.start} to ${report.period.end}</p>

      <div style="background: #1e1b26; border-radius: 14px; padding: 14px; margin-bottom: 12px;">
        <div style="font-size: 11px; text-transform: uppercase; color: #a1a1aa; margin-bottom: 6px;">Daily Finance</div>
        <div style="font-size: 14px;">Income: <strong style="color: #34d399;">${formatRp(report.dailyFinance.income)}</strong></div>
        <div style="font-size: 14px;">Expense: <strong style="color: #fb7185;">${formatRp(report.dailyFinance.expense)}</strong></div>
        <div style="font-size: 14px;">Savings Rate: <strong>${report.dailyFinance.savingsRatePct}%</strong> (${formatRp(report.dailyFinance.net)})</div>
      </div>

      <div style="background: #1e1b26; border-radius: 14px; padding: 14px; margin-bottom: 12px;">
        <div style="font-size: 11px; text-transform: uppercase; color: #a1a1aa; margin-bottom: 6px;">Lamaran & Wedding Fund</div>
        <div style="font-size: 14px;">Combined Fund: <strong style="color: #f472b6;">${formatRp(report.weddingFinance.combinedFund)}</strong> / ${formatRp(report.weddingFinance.totalTarget)} (${report.weddingFinance.progressPct}%)</div>
        <div style="font-size: 13px; color: #d4d4d8;">This week: +${formatRp(report.weddingFinance.weekDeposits)} deposits · -${formatRp(report.weddingFinance.weekExpenses)} expenses</div>
        <div style="font-size: 13px; color: #d4d4d8;">Investments Vault: ${formatRp(report.investments.totalValue)} (${report.investments.gainPct >= 0 ? '+' : ''}${report.investments.gainPct}%)</div>
      </div>

      <div style="background: #1e1b26; border-radius: 14px; padding: 14px; margin-bottom: 16px;">
        <div style="font-size: 11px; text-transform: uppercase; color: #a1a1aa; margin-bottom: 6px;">Wedding Progress & Data Safety</div>
        <div style="font-size: 13px;">Checklist: <strong>${report.progress.tasksDone}/${report.progress.tasksTotal}</strong> (${report.progress.tasksPct}%) · +${report.progress.tasksCompletedThisWeekCount} completed this week</div>
        <div style="font-size: 13px;">Seserahan: <strong>${report.progress.seserahanReady}/${report.progress.seserahanTotal}</strong> bought/wrapped</div>
        <div style="font-size: 12px; color: #34d399; margin-top: 6px;">✓ Fail-safe backups active (${report.backupHealth.totalDiskSnapshots} rolling snapshots on server)</div>
      </div>

      <div style="text-align: center;">
        <a href="https://ourverse.my.id/wedding" style="display: inline-block; padding: 10px 20px; background: #f472b6; color: #0b0a0e; text-decoration: none; font-weight: 700; border-radius: 12px; font-size: 13px;">Open Our Space</a>
      </div>
    </div>
  `;

  const results = [];
  for (const r of report.recipients) {
    const res = await sendCustomEmail({ to: r.email, subject, text, html });
    results.push({ email: r.email, ...res });
  }

  // Persist last sent date in scheduler state file
  saveSchedulerState({ lastWeeklyEmailDate: toIsoDate(getWibDate()) });
  return { sentCount: results.length, recipients: report.recipients.map((r) => r.email), results };
}

function readSchedulerState() {
  ensureBackupsDir();
  try {
    const raw = fs.readFileSync(path.resolve(backupsDir, STATE_FILE), 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function saveSchedulerState(patch) {
  ensureBackupsDir();
  try {
    const current = readSchedulerState();
    const next = { ...current, ...patch };
    fs.writeFileSync(path.resolve(backupsDir, STATE_FILE), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // non-fatal
  }
}

let schedulerTimer = null;

/**
 * Starts automated fail-safe daily disk backup + Sunday Weekly Report email scheduler
 */
function startSchedulers(getDbFn) {
  if (process.env.NODE_ENV === 'test' || schedulerTimer) return;

  const runCheck = async () => {
    try {
      const db = getDbFn();
      const wib = getWibDate();
      const todayWib = toIsoDate(wib);
      const state = readSchedulerState();

      // 1. Daily auto-rolling disk backup (once per WIB calendar day)
      if (state.lastAutoBackupDate !== todayWib) {
        await saveRollingDiskBackup(db, 'daily');
        saveSchedulerState({ lastAutoBackupDate: todayWib });
        console.log(`[Backup] Daily fail-safe snapshot saved for ${todayWib}`);
      }

      // 2. Sunday Weekly Progress & Finance Email Digest (day === 0 in WIB, after 08:00 WIB)
      if (wib.getUTCDay() === 0 && wib.getUTCHours() >= 8 && state.lastWeeklyEmailDate !== todayWib) {
        await sendWeeklyEmailDigest(db).catch((err) => {
          console.warn('[WeeklyDigest] Skipped auto email:', err.message);
        });
      }

      // 3. Daily Vendor Payment Due-Date Push Reminders (7-day & 1-day warnings)
      if (state.lastVendorReminderDate !== todayWib) {
        try {
          const weddingRouter = require('../routes/wedding');
          if (typeof weddingRouter.checkAndSendVendorPaymentReminders === 'function') {
            await weddingRouter.checkAndSendVendorPaymentReminders(db);
            saveSchedulerState({ lastVendorReminderDate: todayWib });
          }
        } catch (err) {
          console.warn('[VendorReminder] Check note:', err.message);
        }
      }

      // 4. Daily Trash Bin auto-purge (7-day retention)
      if (state.lastTrashPurgeDate !== todayWib) {
        try {
          const { purgeExpiredTrash } = require('./trashService');
          await purgeExpiredTrash(db);
          saveSchedulerState({ lastTrashPurgeDate: todayWib });
        } catch (err) {
          console.warn('[Trash] Daily purge note:', err.message);
        }
      }
    } catch (err) {
      console.warn('[Scheduler] Check note:', err.message);
    }
  };

  // Run initial check 30s after boot, then every 4 hours
  setTimeout(runCheck, 30000).unref();
  schedulerTimer = setInterval(runCheck, 4 * 60 * 60 * 1000);
  if (typeof schedulerTimer.unref === 'function') schedulerTimer.unref();
}

module.exports = {
  backupsDir,
  exportFullDatabaseSnapshot,
  saveRollingDiskBackup,
  listDiskBackups,
  readDiskBackup,
  restoreDatabaseSnapshot,
  buildWeeklyReportData,
  sendWeeklyEmailDigest,
  readSchedulerState,
  startSchedulers
};
