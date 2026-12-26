import { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  Database,
  Download,
  Upload,
  FileSpreadsheet,
  BarChart3,
  Mail,
  RefreshCw,
  CheckCircle2,
  Trash2,
  RotateCcw
} from 'lucide-react';
import { apiGet, apiPost, apiDelete } from '../hooks/useApi';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';
import WeeklyReportModal from './WeeklyReportModal';

function formatBytes(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function DataSafetyVault() {
  const { toast, confirm } = useUi();
  const { tr, locale } = useLanguage();
  const [status, setStatus] = useState(null);
  const [trashItems, setTrashItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [sendingWeekly, setSendingWeekly] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [trashBusyId, setTrashBusyId] = useState(null);
  const restoreInputRef = useRef(null);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const [data, trashRes] = await Promise.all([
        apiGet('/api/reports/backup/status'),
        apiGet('/api/reports/trash').catch(() => ({ items: [] }))
      ]);
      setStatus(data);
      setTrashItems(trashRes.items || []);
    } catch (err) {
      console.warn('Backup status load note:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleRestoreTrash = async (item) => {
    setTrashBusyId(item.id);
    try {
      await apiPost(`/api/reports/trash/${item.id}/restore`, {});
      toast.success(tr(`Restored "${item.label}"!`, `Berhasil memulihkan "${item.label}"!`));
      await loadStatus();
    } catch (err) {
      toast.error(err.message || tr('Could not restore item', 'Gagal memulihkan item'));
    } finally {
      setTrashBusyId(null);
    }
  };

  const handleDeleteTrashForever = async (item) => {
    const ok = await confirm({
      title: tr('Delete Permanently?', 'Hapus Permanen?'),
      message: tr(
        `"${item.label}" cannot be recovered after this.`,
        `"${item.label}" tidak dapat dipulihkan lagi setelah ini.`
      ),
      confirmText: tr('Delete Forever', 'Hapus Permanen'),
      danger: true
    });
    if (!ok) return;
    setTrashBusyId(item.id);
    try {
      await apiDelete(`/api/reports/trash/${item.id}`);
      toast.success(tr('Deleted permanently', 'Dihapus permanen'));
      await loadStatus();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setTrashBusyId(null);
    }
  };

  const handleEmptyTrash = async () => {
    const ok = await confirm({
      title: tr('Empty Trash Bin?', 'Kosongkan Tempat Sampah?'),
      message: tr(
        `Permanently remove all ${trashItems.length} item(s)?`,
        `Hapus permanen semua ${trashItems.length} item?`
      ),
      confirmText: tr('Empty Trash', 'Kosongkan'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete('/api/reports/trash');
      toast.success(tr('Trash bin emptied', 'Tempat sampah dikosongkan'));
      await loadStatus();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateSnapshot = async () => {
    setCreatingBackup(true);
    try {
      await apiPost('/api/reports/backup/create', {});
      toast.success(tr('Fail-safe server snapshot saved!', 'Cuplikan cadangan server tersimpan!'));
      await loadStatus();
    } catch (err) {
      toast.error(err.message || tr('Could not create backup', 'Gagal membuat cadangan'));
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDownloadFile = (url, label) => {
    toast.info(tr('Downloading {label}...', 'Mengunduh {label}...', { label }));
    window.location.href = url;
  };

  const handleSendWeeklyEmail = async () => {
    setSendingWeekly(true);
    try {
      const res = await apiPost('/api/reports/weekly/send-email', {});
      toast.success(res.message || tr('Weekly report sent to your emails!', 'Laporan mingguan terkirim ke email kalian!'));
      await loadStatus();
    } catch (err) {
      toast.error(err.message || tr('Could not send weekly email', 'Gagal mengirim email mingguan'));
    } finally {
      setSendingWeekly(false);
    }
  };

  const handleRestoreSelected = async (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !parsed.tables) {
        toast.error(tr('Invalid Our Space backup file (.json).', 'File cadangan Our Space (.json) tidak valid.'));
        return;
      }

      const summary = [
        tr('Backup Date: {date}', 'Tanggal Cadangan: {date}', {
          date: parsed.createdAt ? new Date(parsed.createdAt).toLocaleString(locale) : tr('Unknown', 'Tidak diketahui')
        }),
        tr('Daily Finance: {count} entries', 'Keuangan Harian: {count} entri', {
          count: parsed.counts?.finance_entries ?? parsed.tables.finance_entries?.length ?? 0
        }),
        tr('Wedding Ledger: {count} entries', 'Buku Kas Pernikahan: {count} entri', {
          count: parsed.counts?.wedding_transactions ?? parsed.tables.wedding_transactions?.length ?? 0
        }),
        tr('Investments: {count} pockets', 'Investasi: {count} kantong', {
          count: parsed.counts?.investments ?? parsed.tables.investments?.length ?? 0
        }),
        tr('Meetings & Notes: {count} notes', 'Rapat & Catatan: {count} catatan', {
          count: parsed.counts?.wedding_notes ?? parsed.tables.wedding_notes?.length ?? 0
        })
      ].join('\n');

      const ok = await confirm({
        title: tr('Restore from this backup?', 'Pulihkan dari cadangan ini?'),
        message: `${summary}\n\n${tr(
          'An automatic pre-restore safety snapshot of your current data will be saved on the server first.',
          'Cuplikan pengaman otomatis dari data saat ini akan disimpan di server terlebih dahulu.'
        )}`,
        confirmText: tr('Restore Safely', 'Pulihkan dengan Aman'),
        danger: true
      });
      if (!ok) return;

      setRestoring(true);
      const res = await apiPost('/api/reports/backup/restore', { snapshot: parsed });
      toast.success(res.message || tr('Data restored safely!', 'Data berhasil dipulihkan dengan aman!'));
      await loadStatus();
    } catch (err) {
      toast.error(
        err.message ||
          tr(
            'Restore failed — your existing data was not changed.',
            'Pemulihan gagal — data yang ada tidak berubah.'
          )
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="app-card p-5 space-y-4">
      <input
        ref={restoreInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleRestoreSelected}
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
            style={{ background: 'var(--color-accent-light)', color: 'var(--color-accent)' }}
          >
            <ShieldCheck className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white">
              {tr('Security, Excel Reports & Fail-Safe Vault', 'Keamanan, Laporan Excel & Brankas Cadangan')}
            </h3>
            <p className="text-[11px] text-zinc-400">
              {tr(
                'Your private data is protected, auto-backed up daily, and exportable anytime',
                'Data pribadi kalian terlindungi, dicadangkan otomatis setiap hari, dan dapat diekspor kapan saja'
              )}
            </p>
          </div>
        </div>
        <span className="text-[10px] px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 font-semibold inline-flex items-center gap-1 shrink-0">
          <CheckCircle2 className="w-3 h-3" />
          {tr('Protected', 'Terlindungi')}
        </span>
      </div>

      {/* Active Security Shield Badges */}
      <div className="flex flex-wrap gap-1.5 text-[10px]">
        {[
          tr('Strict CORS', 'CORS Ketat'),
          tr('Private Auth Uploads', 'Unggahan Terautentikasi'),
          tr('Safe File Filter', 'Filter File Aman'),
          tr('Rate Limit Guard', 'Pelindung Batas Akses'),
          tr('SHA-256 Verified Backups', 'Cadangan Terverifikasi SHA-256'),
          tr('Auto Sunday Weekly Email', 'Email Mingguan Otomatis (Minggu)')
        ].map((item) => (
          <span
            key={item}
            className="px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.07] text-zinc-300"
          >
            ✓ {item}
          </span>
        ))}
      </div>

      {/* Weekly Report & Excel Center */}
      <div className="space-y-2">
        <p className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500">
          {tr('Weekly Reports & Excel (.xlsx)', 'Laporan Mingguan & Excel (.xlsx)')}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="btn-primary text-xs py-2.5 px-3"
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span>{tr('Open Weekly Report', 'Buka Laporan Mingguan')}</span>
          </button>
          <button
            type="button"
            onClick={handleSendWeeklyEmail}
            disabled={sendingWeekly}
            className="btn-secondary text-xs py-2.5 px-3"
          >
            <Mail className="w-3.5 h-3.5 shrink-0" />
            <span>
              {sendingWeekly ? tr('Sending Email...', 'Mengirim Email...') : tr('Email Weekly Report Now', 'Kirim Email Laporan Sekarang')}
            </span>
          </button>
          <button
            type="button"
            onClick={() =>
              handleDownloadFile(
                '/api/reports/export/excel',
                tr('Live Excel Workbook (.xlsx)', 'Berkas Excel Langsung (.xlsx)')
              )
            }
            className="btn-secondary text-xs py-2.5 px-3"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
            <span>{tr('Export Live Data (.xlsx)', 'Ekspor Data Langsung (.xlsx)')}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              handleDownloadFile(
                '/api/reports/export/template',
                tr('Blank Excel Template (.xlsx)', 'Templat Excel Kosong (.xlsx)')
              )
            }
            className="btn-secondary text-xs py-2.5 px-3"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>{tr('Download Excel Template', 'Unduh Templat Excel')}</span>
          </button>
        </div>
      </div>

      {/* Fail-Safe Backup & Restore Controls */}
      <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500 flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5" />
            {tr('Fail-Safe Data Backup & Recovery', 'Cadangan & Pemulihan Data Otomatis')}
          </p>
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="text-[11px] text-zinc-400 hover:text-white inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            {tr('Refresh', 'Muat Ulang')}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={handleCreateSnapshot}
            disabled={creatingBackup}
            className="btn-secondary text-xs py-2.5 px-3"
          >
            <Database className="w-3.5 h-3.5 shrink-0" />
            <span>{creatingBackup ? tr('Saving...', 'Menyimpan...') : tr('Save Snapshot', 'Simpan Cuplikan')}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              handleDownloadFile('/api/reports/backup/download', tr('Full Backup (.json)', 'Cadangan Penuh (.json)'))
            }
            className="btn-secondary text-xs py-2.5 px-3"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>{tr('Download JSON', 'Unduh JSON')}</span>
          </button>
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            disabled={restoring}
            className="btn-secondary text-xs py-2.5 px-3 border-amber-500/25 text-amber-200 hover:bg-amber-500/10"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>{restoring ? tr('Restoring...', 'Memulihkan...') : tr('Restore JSON', 'Pulihkan JSON')}</span>
          </button>
        </div>

        {/* Server Rolling Snapshots List */}
        {status?.backups?.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <p className="text-[11px] text-zinc-400">
              {tr(
                'Rolling server snapshots ({count}/{max} stored safely on cPanel disk):',
                'Cuplikan server bergulir ({count}/{max} tersimpan aman di disk cPanel):',
                { count: status.backups.length, max: status.maxRetention }
              )}
            </p>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {status.backups.slice(0, 5).map((b) => (
                <div
                  key={b.filename}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-zinc-200 font-medium truncate">
                      {new Date(b.createdAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      {b.reason} · {formatBytes(b.sizeBytes)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadFile(
                        `/api/reports/backup/download?file=${encodeURIComponent(b.filename)}`,
                        b.filename
                      )
                    }
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/15 text-zinc-200 shrink-0"
                  >
                    {tr('Download', 'Unduh')}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Trash Bin (7-Day Recovery) */}
      <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500 flex items-center gap-1.5">
            <Trash2 className="w-3.5 h-3.5" />
            {tr('Trash Bin (7-Day Recovery)', 'Tempat Sampah (Pemulihan 7 Hari)')}
          </p>
          {trashItems.length > 0 && (
            <button
              type="button"
              onClick={handleEmptyTrash}
              className="text-[11px] text-rose-400 hover:text-rose-300 font-medium"
            >
              {tr('Empty Trash', 'Kosongkan')}
            </button>
          )}
        </div>

        {trashItems.length === 0 ? (
          <p className="text-xs text-zinc-500 px-3 py-2.5 rounded-xl bg-white/[0.02] border border-white/[0.05]">
            {tr(
              'Trash is empty. Deleted planner items, vendors, tasks, notes, guests, and transactions stay recoverable here for 7 days.',
              'Tempat sampah kosong. Item planner, vendor, tugas, catatan, tamu, dan transaksi yang dihapus dapat dipulihkan selama 7 hari di sini.'
            )}
          </p>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {trashItems.map((item) => {
              const daysLeft = Math.max(
                0,
                Math.ceil((new Date(item.expires_at).getTime() - Date.now()) / 86400000)
              );
              const busy = trashBusyId === item.id;
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-zinc-200 font-medium truncate">{item.label}</p>
                    <p className="text-[10px] text-zinc-500">
                      {item.entity_type} · {tr(`${daysLeft}d left`, `${daysLeft}h tersisa`)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRestoreTrash(item)}
                      className="text-[11px] px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {tr('Restore', 'Pulihkan')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteTrashForever(item)}
                      className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300"
                      title={tr('Delete permanently', 'Hapus permanen')}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <WeeklyReportModal isOpen={reportOpen} onClose={() => setReportOpen(false)} />
    </div>
  );
}
