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
  CheckCircle2
} from 'lucide-react';
import { apiGet, apiPost } from '../hooks/useApi';
import { useUi } from './UiProvider';
import WeeklyReportModal from './WeeklyReportModal';

function formatBytes(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function DataSafetyVault() {
  const { toast, confirm } = useUi();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [sendingWeekly, setSendingWeekly] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const restoreInputRef = useRef(null);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const data = await apiGet('/api/reports/backup/status');
      setStatus(data);
    } catch (err) {
      console.warn('Backup status load note:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleCreateSnapshot = async () => {
    setCreatingBackup(true);
    try {
      await apiPost('/api/reports/backup/create', {});
      toast.success('Fail-safe server snapshot saved!');
      await loadStatus();
    } catch (err) {
      toast.error(err.message || 'Could not create backup');
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDownloadFile = (url, label) => {
    toast.info(`Downloading ${label}...`);
    window.location.href = url;
  };

  const handleSendWeeklyEmail = async () => {
    setSendingWeekly(true);
    try {
      const res = await apiPost('/api/reports/weekly/send-email', {});
      toast.success(res.message || 'Weekly report sent to your emails!');
      await loadStatus();
    } catch (err) {
      toast.error(err.message || 'Could not send weekly email');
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
        toast.error('Invalid Our Space backup file (.json).');
        return;
      }

      const summary = [
        `Backup Date: ${parsed.createdAt ? new Date(parsed.createdAt).toLocaleString() : 'Unknown'}`,
        `Daily Finance: ${parsed.counts?.finance_entries ?? parsed.tables.finance_entries?.length ?? 0} entries`,
        `Wedding Ledger: ${parsed.counts?.wedding_transactions ?? parsed.tables.wedding_transactions?.length ?? 0} entries`,
        `Investments: ${parsed.counts?.investments ?? parsed.tables.investments?.length ?? 0} pockets`,
        `Meetings & Notes: ${parsed.counts?.wedding_notes ?? parsed.tables.wedding_notes?.length ?? 0} notes`
      ].join('\n');

      const ok = await confirm({
        title: 'Restore from this backup?',
        message: `${summary}\n\nAn automatic pre-restore safety snapshot of your current data will be saved on the server first.`,
        confirmText: 'Restore Safely',
        danger: true
      });
      if (!ok) return;

      setRestoring(true);
      const res = await apiPost('/api/reports/backup/restore', { snapshot: parsed });
      toast.success(res.message || 'Data restored safely!');
      await loadStatus();
    } catch (err) {
      toast.error(err.message || 'Restore failed — your existing data was not changed.');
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
            <h3 className="text-sm font-bold text-white">Security, Excel Reports & Fail-Safe Vault</h3>
            <p className="text-[11px] text-zinc-400">
              Your private data is protected, auto-backed up daily, and exportable anytime
            </p>
          </div>
        </div>
        <span className="text-[10px] px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 font-semibold inline-flex items-center gap-1 shrink-0">
          <CheckCircle2 className="w-3 h-3" />
          Protected
        </span>
      </div>

      {/* Active Security Shield Badges */}
      <div className="flex flex-wrap gap-1.5 text-[10px]">
        {[
          'Strict CORS',
          'Private Auth Uploads',
          'Safe File Filter',
          'Rate Limit Guard',
          'SHA-256 Verified Backups',
          'Auto Sunday Weekly Email'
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
          Weekly Reports & Excel (.xlsx)
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="btn-primary text-xs py-2.5 px-3"
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span>Open Weekly Report</span>
          </button>
          <button
            type="button"
            onClick={handleSendWeeklyEmail}
            disabled={sendingWeekly}
            className="btn-secondary text-xs py-2.5 px-3"
          >
            <Mail className="w-3.5 h-3.5 shrink-0" />
            <span>{sendingWeekly ? 'Sending Email...' : 'Email Weekly Report Now'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadFile('/api/reports/export/excel', 'Live Excel Workbook (.xlsx)')}
            className="btn-secondary text-xs py-2.5 px-3"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
            <span>Export Live Data (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadFile('/api/reports/export/template', 'Blank Excel Template (.xlsx)')}
            className="btn-secondary text-xs py-2.5 px-3"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Download Excel Template</span>
          </button>
        </div>
      </div>

      {/* Fail-Safe Backup & Restore Controls */}
      <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500 flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5" />
            Fail-Safe Data Backup & Recovery
          </p>
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="text-[11px] text-zinc-400 hover:text-white inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            Refresh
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
            <span>{creatingBackup ? 'Saving...' : 'Save Snapshot'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadFile('/api/reports/backup/download', 'Full Backup (.json)')}
            className="btn-secondary text-xs py-2.5 px-3"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Download JSON</span>
          </button>
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            disabled={restoring}
            className="btn-secondary text-xs py-2.5 px-3 border-amber-500/25 text-amber-200 hover:bg-amber-500/10"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>{restoring ? 'Restoring...' : 'Restore JSON'}</span>
          </button>
        </div>

        {/* Server Rolling Snapshots List */}
        {status?.backups?.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <p className="text-[11px] text-zinc-400">
              Rolling server snapshots ({status.backups.length}/{status.maxRetention} stored safely on cPanel disk):
            </p>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {status.backups.slice(0, 5).map((b) => (
                <div
                  key={b.filename}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-zinc-200 font-medium truncate">
                      {new Date(b.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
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
                    Download
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <WeeklyReportModal isOpen={reportOpen} onClose={() => setReportOpen(false)} />
    </div>
  );
}
