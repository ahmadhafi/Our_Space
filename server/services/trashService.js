/**
 * Soft-Delete / Undo Trash Bin Service (7-day retention)
 * Stores deleted row snapshots before permanent DELETE so users can recover mistakes safely.
 */
const { getDb } = require('../db/connection');
const { deleteMedia } = require('./storage');

const RESTORABLE_TABLES = {
  seserahan: 'wedding_seserahan',
  vendor: 'wedding_vendors',
  task: 'wedding_tasks',
  note: 'wedding_notes',
  guest: 'wedding_guests',
  finance_entry: 'finance_entries',
  wedding_tx: 'wedding_transactions',
  couple_event: 'couple_events',
  wedding_document: 'wedding_documents',
  time_capsule: 'time_capsules'
};

async function moveToTrash(db, { entityType, entityId, label, payload, deletedBy, mediaPaths = [] }) {
  if (!RESTORABLE_TABLES[entityType] || !payload) return null;
  try {
    const cleanMedia = Array.isArray(mediaPaths) ? mediaPaths.filter(Boolean) : [];
    const { rows } = await db.query(
      `INSERT INTO trash_items (entity_type, entity_id, label, payload_json, media_paths, deleted_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW() + INTERVAL '7 days')
       RETURNING id, entity_type, entity_id, label, deleted_at, expires_at`,
      [
        entityType,
        Number(entityId) || null,
        String(label || `${entityType} #${entityId}`).slice(0, 160),
        JSON.stringify(payload),
        JSON.stringify(cleanMedia),
        deletedBy || null
      ]
    );
    return rows[0];
  } catch (err) {
    console.warn('[Trash] Could not snapshot deleted item:', err.message);
    return null;
  }
}

async function listTrash(db) {
  await purgeExpiredTrash(db);
  const { rows } = await db.query(`
    SELECT t.id, t.entity_type, t.entity_id, t.label, t.deleted_at, t.expires_at,
           COALESCE(u.display_name, u.username, '') AS deleted_by_name
    FROM trash_items t
    LEFT JOIN users u ON t.deleted_by = u.id
    ORDER BY t.deleted_at DESC
    LIMIT 100
  `);
  return rows;
}

async function restoreTrashItem(trashId) {
  const db = getDb();
  const { rows } = await db.query('SELECT * FROM trash_items WHERE id = $1', [trashId]);
  if (!rows.length) {
    const err = new Error('Trash item not found or already expired');
    err.statusCode = 404;
    throw err;
  }
  const item = rows[0];
  const tableName = RESTORABLE_TABLES[item.entity_type];
  if (!tableName) {
    const err = new Error('Unsupported item type');
    err.statusCode = 400;
    throw err;
  }

  let payload;
  try {
    payload = typeof item.payload_json === 'string' ? JSON.parse(item.payload_json) : item.payload_json;
  } catch {
    const err = new Error('Corrupted trash snapshot');
    err.statusCode = 400;
    throw err;
  }

  // Filter strictly to existing columns on the target table (handles future/past migrations safely)
  const { rows: colRows } = await db.query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
    [tableName]
  );
  const validCols = new Set(colRows.map((c) => c.column_name));
  const cols = Object.keys(payload).filter((k) => validCols.has(k) && k !== 'id');

  if (cols.length === 0) {
    const err = new Error('No restorable fields found');
    err.statusCode = 400;
    throw err;
  }

  const values = cols.map((k) => {
    const val = payload[k];
    if (val !== null && typeof val === 'object' && !(val instanceof Date)) {
      return JSON.stringify(val);
    }
    return val;
  });

  const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
  const colList = cols.map((c) => `"${c}"`).join(', ');

  // Insert back cleanly (preserve original row without violating PK collisions)
  const { rows: restoredRows } = await db.query(
    `INSERT INTO "${tableName}" (${colList}) VALUES (${placeholders}) RETURNING *`,
    values
  );
  await db.query('DELETE FROM trash_items WHERE id = $1', [trashId]);

  return { entityType: item.entity_type, label: item.label, restored: restoredRows[0] };
}

async function deleteMediaFromTrashRow(row) {
  try {
    const paths = typeof row.media_paths === 'string' ? JSON.parse(row.media_paths) : (row.media_paths || []);
    if (Array.isArray(paths)) {
      for (const p of paths) {
        if (p) await deleteMedia(p).catch(() => {});
      }
    }
  } catch (err) {
    console.warn('[Trash] Media cleanup note:', err.message);
  }
}

async function deleteTrashItemPermanently(trashId) {
  const db = getDb();
  const { rows } = await db.query('DELETE FROM trash_items WHERE id = $1 RETURNING *', [trashId]);
  if (!rows.length) {
    const err = new Error('Trash item not found');
    err.statusCode = 404;
    throw err;
  }
  await deleteMediaFromTrashRow(rows[0]);
  return { deletedId: rows[0].id };
}

async function emptyTrash() {
  const db = getDb();
  const { rows } = await db.query('DELETE FROM trash_items RETURNING *');
  for (const row of rows) {
    await deleteMediaFromTrashRow(row);
  }
  return { deletedCount: rows.length };
}

async function purgeExpiredTrash(dbArg = null) {
  const db = dbArg || getDb();
  try {
    const { rows } = await db.query('DELETE FROM trash_items WHERE expires_at <= NOW() RETURNING *');
    for (const row of rows) {
      await deleteMediaFromTrashRow(row);
    }
    if (rows.length > 0) {
      console.log(`[Trash] Purged ${rows.length} expired trash item(s)`);
    }
    return rows.length;
  } catch (err) {
    console.warn('[Trash] Expired purge note:', err.message);
    return 0;
  }
}

module.exports = {
  moveToTrash,
  listTrash,
  restoreTrashItem,
  deleteTrashItemPermanently,
  emptyTrash,
  purgeExpiredTrash
};
