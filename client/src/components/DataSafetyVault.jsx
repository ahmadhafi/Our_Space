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
  RotateCcw,
  ChevronDown
} from 'lucide-react';
import { apiGet, apiPost, apiDelete } from '../hooks/useApi';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';
import { markLocalBackupNow, isWeeklyBackupDue, getLastLocalBackupAt } from '../utils/appLock';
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
  const [openSection, setOpenSection] = useState(null); // null | 'reports' | 'backup' | 'trash'
  const [lastLocalBackup, setLastLocalBackup] = useState(() => getLastLocalBackupAt());
  const restoreInputRef = useRef(null);

  const toggleSection = (key) => setOpenSection((cur) => (cur === key ? null : key));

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
    const onBackup = () => setLastLocalBackup(getLastLocalBackupAt());
    window.addEventListener('ourspace-backup-changed', onBackup);
    return () => window.removeEventListener('ourspace-backup-changed', onBackup);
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
      markLocalBackupNow();
      toast.success(tr('Fail-safe server snapshot saved!', 'Cuplikan cadangan server tersimpan!'));
      await loadStatus();
    } catch (err) {
      toast.error(err.message || tr('Could not create backup', 'Gagal membuat cadangan'));
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDownloadFile = (url, label) => {
    markLocalBackupNow();
    toast.info(tr('Downloading {label}...', 'Mengunduh {label}...', { label }));
    window.location.href = url;
  };

  const handleSendWeeklyEmail = async () => {
    setSendingWeekly(true);
    try {
      const res = await apiPost('/api/reports/weekly/send-email', {});
      toast.success(res.message || tr('Weekly report sent!', 'Laporan mingguan terkirim!'));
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
        toast.error(tr('Invalid backup file (.json).', 'File cadangan (.json) tidak valid.'));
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
        })
      ].join('\n');

      const ok = await confirm({
        title: tr('Restore from this backup?', 'Pulihkan dari cadangan ini?'),
        message: `${summary}\n\n${tr(
          'An automatic pre-restore safety snapshot will be saved first.',
          'Cuplikan pengaman otomatis akan disimpan terlebih dahulu.'
        )}`,
        confirmText: tr('Restore Safely', 'Pulihkan'),
        danger: true
      });
      if (!ok) return;

      setRestoring(true);
      const res = await apiPost('/api/reports/backup/restore', { snapshot: parsed });
      toast.success(res.message || tr('Data restored safely!', 'Data berhasil dipulihkan!'));
      await loadStatus();
    } catch (err) {
      toast.error(err.message || tr('Restore failed.', 'Pemulihan gagal.'));
    } finally {
      setRestoring(false);
    }
  };

  const snapCount = status?.backups?.length ?? 0;
  const maxSnap = status?.maxRetention ?? 14;
  const latestServerSnap = status?.backups?.[0]?.createdAt || null;
  const backupDue = !loading && isWeeklyBackupDue(latestServerSnap);
  const lastBackupLabel = lastLocalBackup
    ? new Date(lastLocalBackup).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
    : null;

  return (
    <div className="app-card p-4 space-y-2.5">
      <input
        ref={restoreInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleRestoreSelected}
      />

      {/* Minimal Summary Header */}
      <div className="flex items-center justify-between gap-2 pb-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'var(--color-accent-light)', color: 'var(--color-accent)' }}
          >
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">
              {tr('Data & Reports', 'Data & Laporan')}
            </h3>
            <p className="text-[11px] text-zinc-400 truncate">
              {tr(`${snapCount}/${maxSnap} snapshots · Trash: ${trashItems.length}`, `${snapCount}/${maxSnap} cadangan · Sampah: ${trashItems.length}`)}
              {lastBackupLabel ? tr(` · Downloaded ${lastBackupLabel}`, ` · Diunduh ${lastBackupLabel}`) : ''}
            </p>
          </div>
        </div>
        <span
          className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold inline-flex items-center gap-1 shrink-0 ${
            backupDue
              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
          }`}
        >
          <CheckCircle2 className="w-3 h-3" />
          {backupDue ? tr('Backup Due', 'Waktunya Backup') : tr('Safe', 'Aman')}
        </span>
      </div>

      {/* Gentle Weekly Backup Reminder Strip */}
      {backupDue && (
        <div className="rounded-xl p-3 bg-amber-500/10 border border-amber-400/25 flex items-center justify-between gap-2.5">
          <p className="text-[11px] text-amber-100 leading-snug">
            {tr(
              'Weekly reminder: download a fresh backup copy to keep your wedding data extra safe.',
              'Pengingat mingguan: unduh salinan backup agar data pernikahan tetap ekstra aman.'
            )}
          </p>
          <button
            type="button"
            onClick={() => handleDownloadFile('/api/reports/backup/download', tr('Full Backup (.json)', 'Backup Penuh (.json)'))}
            className="px-2.5 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
          >
            <Download className="w-3 h-3" />
            <span>{tr('Backup', 'Unduh')}</span>
          </button>
        </div>
      )}

      {/* Accordion 1: Reports & Excel */}
      <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('reports')}
          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition-colors"
        >
          <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-2">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            {tr('Weekly Report & Excel', 'Laporan & Excel (.xlsx)')}
          </span>
          <ChevronDown className={`w-4 h-4 text-zinc-400 transition-transform ${openSection === 'reports' ? 'rotate-180' : ''}`} />
        </button>

        {openSection === 'reports' && (
          <div className="px-3 pb-3 pt-1 grid grid-cols-2 gap-2 border-t border-white/5">
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="btn-primary text-[11px] py-2 px-2.5"
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tr('Weekly Report', 'Laporan')}</span>
            </button>
            <button
              type="button"
              onClick={handleSendWeeklyEmail}
              disabled={sendingWeekly}
              className="btn-secondary text-[11px] py-2 px-2.5"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{sendingWeekly ? tr('Sending…', 'Mengirim…') : tr('Email Report', 'Kirim Email')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadFile('/api/reports/export/excel', tr('Excel Workbook', 'Excel Langsung'))}
              className="btn-secondary text-[11px] py-2 px-2.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
              <span className="truncate">{tr('Export .xlsx', 'Ekspor .xlsx')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadFile('/api/reports/export/template', tr('Excel Template', 'Templat Excel'))}
              className="btn-secondary text-[11px] py-2 px-2.5"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tr('Template', 'Templat')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Accordion 2: Backups & Security */}
      <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('backup')}
          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition-colors"
        >
          <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-2">
            <Database className="w-3.5 h-3.5 text-sky-400" />
            {tr('Backup & Security', 'Cadangan & Keamanan')}
            <span className="text-[10px] font-normal text-zinc-500">({snapCount}/{maxSnap})</span>
          </span>
          <ChevronDown className={`w-4 h-4 text-zinc-400 transition-transform ${openSection === 'backup' ? 'rotate-180' : ''}`} />
        </button>

        {openSection === 'backup' && (
          <div className="px-3 pb-3 pt-2 space-y-2.5 border-t border-white/5">
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={handleCreateSnapshot}
                disabled={creatingBackup}
                className="btn-secondary text-[11px] py-2 px-2"
              >
                <Database className="w-3 h-3 shrink-0" />
                <span className="truncate">{creatingBackup ? tr('Saving…', 'Simpan…') : tr('Save', 'Simpan')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadFile('/api/reports/backup/download', tr('Backup JSON', 'Cadangan JSON'))}
                className="btn-secondary text-[11px] py-2 px-2"
              >
                <Download className="w-3 h-3 shrink-0" />
                <span className="truncate">JSON</span>
              </button>
              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                disabled={restoring}
                className="btn-secondary text-[11px] py-2 px-2 border-amber-500/25 text-amber-200 hover:bg-amber-500/10"
              >
                <Upload className="w-3 h-3 shrink-0" />
                <span className="truncate">{restoring ? tr('Wait…', 'Proses…') : tr('Restore', 'Pulihkan')}</span>
              </button>
            </div>

            {status?.backups?.length > 0 && (
              <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
                <div className="flex items-center justify-between text-[10px] text-zinc-500">
                  <span>{tr('Recent snapshots', 'Cadangan terakhir')}</span>
                  <button
                    type="button"
                    onClick={loadStatus}
                    disabled={loading}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <RefreshCw className={`w-2.5 h-2.5 ${loading ? 'animate-spin' : ''}`} />
                    {tr('Refresh', 'Segarkan')}
                  </button>
                </div>
                {status.backups.slice(0, 5).map((b) => (
                  <div
                    key={b.filename}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/25 text-[11px]"
                  >
                    <span className="text-zinc-300 truncate">
                      {new Date(b.createdAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
                      <span className="text-zinc-500"> · {formatBytes(b.sizeBytes)}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDownloadFile(`/api/reports/backup/download?file=${encodeURIComponent(b.filename)}`, b.filename)}
                      className="text-[10px] px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-zinc-200 shrink-0"
                    >
                      {tr('Get', 'Unduh')}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-1 text-[10px] text-zinc-400">
              {[
                'CORS',
                tr('Auth Uploads', 'Upload Aman'),
                tr('Rate Limit', 'Batas Akses'),
                'SHA-256'
              ].map((badge) => (
                <span key={badge} className="px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.06]">
                  ✓ {badge}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Accordion 3: Trash Bin (7-Day Recovery) */}
      <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('trash')}
          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition-colors"
        >
          <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-2">
            <Trash2 className="w-3.5 h-3.5 text-zinc-400" />
            {tr('Trash Bin (7-Day)', 'Tempat Sampah (7 Hari)')}
            {trashItems.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-bold">
                {trashItems.length}
              </span>
            )}
          </span>
          <ChevronDown className={`w-4 h-4 text-zinc-400 transition-transform ${openSection === 'trash' ? 'rotate-180' : ''}`} />
        </button>

        {openSection === 'trash' && (
          <div className="px-3 pb-3 pt-2 space-y-2 border-t border-white/5">
            {trashItems.length === 0 ? (
              <p className="text-[11px] text-zinc-500">
                {tr(
                  'Empty. Deleted items stay recoverable here for 7 days.',
                  'Kosong. Item yang dihapus dapat dipulihkan 7 hari di sini.'
                )}
              </p>
            ) : (
              <>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleEmptyTrash}
                    className="text-[11px] text-rose-400 hover:text-rose-300 font-semibold"
                  >
                    {tr('Empty All', 'Kosongkan')}
                  </button>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {trashItems.map((item) => {
                    const daysLeft = Math.max(0, Math.ceil((new Date(item.expires_at).getTime() - Date.now()) / 86400000));
                    const busy = trashBusyId === item.id;
                    return (
                      <div key={item.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/25 text-xs">
                        <div className="min-w-0 flex-1">
                          <p className="text-zinc-200 font-medium truncate">{item.label}</p>
                          <p className="text-[10px] text-zinc-500">{item.entity_type} · {tr(`${daysLeft}d left`, `${daysLeft}h`)}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRestoreTrash(item)}
                            className="text-[10px] px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            {tr('Restore', 'Pulihkan')}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteTrashForever(item)}
                            className="p-1 rounded bg-white/5 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <WeeklyReportModal isOpen={reportOpen} onClose={() => setReportOpen(false)} />
    </div>
  );
}
