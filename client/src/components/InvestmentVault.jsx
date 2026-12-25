import { useState, useRef } from 'react';
import {
  TrendingUp,
  RefreshCw,
  Camera,
  Plus,
  Pencil,
  Trash2,
  Heart,
  X,
  Check
} from 'lucide-react';
import { apiPost, apiPut, apiDelete } from '../hooks/useApi';
import { scanReceiptImage } from '../utils/receiptOcr';
import { useUi } from './UiProvider';

const PLATFORMS = ['Bibit', 'Bareksa', 'Stockbit', 'Ajaib', 'Pegadaian', 'Deposito', 'Pluang', 'Other'];
const ASSET_TYPES = [
  { id: 'mutual_fund', label: 'Mutual Fund (Reksa Dana)' },
  { id: 'gold', label: 'Gold (Gram — Live Sync)' },
  { id: 'stock', label: 'Stocks (Ticker — Live Sync)' },
  { id: 'crypto', label: 'Crypto (Symbol — Live Sync)' },
  { id: 'deposit', label: 'Time Deposit / Bank' },
  { id: 'other', label: 'Other Asset' }
];

const formatRp = (n) => `Rp ${Math.round(Number(n || 0)).toLocaleString('id-ID')}`;

export default function InvestmentVault({ investmentsData, hideBalance, onRefresh, onCelebrate }) {
  const { toast, confirm } = useUi();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const scanInputRef = useRef(null);

  const [form, setForm] = useState({
    platform: 'Bibit',
    name: '',
    asset_type: 'mutual_fund',
    ticker: '',
    units: '',
    invested_amount: '',
    current_value: '',
    include_in_wedding: true,
    notes: ''
  });

  const investments = investmentsData?.investments || [];
  const summary = investmentsData?.summary || {
    totalValue: 0,
    totalInvested: 0,
    totalGain: 0,
    gainPct: 0,
    weddingAllocatedValue: 0,
    byPlatform: []
  };

  const displayAmount = (amt) => (hideBalance ? 'Rp ••••••' : formatRp(amt));

  const openAddModal = (prefill = {}) => {
    setEditingId(null);
    setForm({
      platform: prefill.platform || 'Bibit',
      name: prefill.name || '',
      asset_type: prefill.asset_type || 'mutual_fund',
      ticker: prefill.ticker || '',
      units: prefill.units ? String(prefill.units) : '',
      invested_amount: prefill.invested_amount ? String(prefill.invested_amount) : '',
      current_value: prefill.current_value ? String(prefill.current_value) : '',
      include_in_wedding: prefill.include_in_wedding ?? true,
      notes: prefill.notes || ''
    });
    setModalOpen(true);
  };

  const openEditModal = (inv) => {
    setEditingId(inv.id);
    setForm({
      platform: inv.platform || 'Bibit',
      name: inv.name || '',
      asset_type: inv.asset_type || 'mutual_fund',
      ticker: inv.ticker || '',
      units: inv.units ? String(inv.units) : '',
      invested_amount: inv.invested_amount ? String(inv.invested_amount) : '',
      current_value: inv.current_value ? String(inv.current_value) : '',
      include_in_wedding: Boolean(inv.include_in_wedding),
      notes: inv.notes || ''
    });
    setModalOpen(true);
  };

  const handleScreenshotScan = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (e.target) e.target.value = '';

    setScanning(true);
    toast.info('Scanning Bibit / Bareksa screenshot...');
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const result = await scanReceiptImage(dataUrl);
      const raw = (result.rawText || '').toLowerCase();
      let detectedPlatform = 'Bibit';
      if (raw.includes('bareksa')) detectedPlatform = 'Bareksa';
      else if (raw.includes('stockbit')) detectedPlatform = 'Stockbit';
      else if (raw.includes('ajaib')) detectedPlatform = 'Ajaib';
      else if (raw.includes('pegadaian') || raw.includes('emas')) detectedPlatform = 'Pegadaian';
      else if (raw.includes('pluang')) detectedPlatform = 'Pluang';

      // Pick the largest detected Rupiah amount as portfolio total
      const largestAmount =
        Array.isArray(result.allAmounts) && result.allAmounts.length > 0
          ? Math.max(...result.allAmounts.map((n) => Number(n) || 0))
          : Number(result.amount || 0);

      openAddModal({
        platform: detectedPlatform,
        name: `${detectedPlatform} Portfolio`,
        asset_type: detectedPlatform === 'Pegadaian' ? 'gold' : 'mutual_fund',
        current_value: largestAmount > 0 ? largestAmount : '',
        invested_amount: largestAmount > 0 ? largestAmount : '',
        include_in_wedding: true
      });

      if (largestAmount > 0) {
        toast.success(`Detected ${detectedPlatform}: ${formatRp(largestAmount)}. Confirm details to save.`);
      } else {
        toast.info(`Screenshot scanned (${detectedPlatform}). Enter your latest balance below.`);
      }
    } catch {
      toast.error('Could not read screenshot automatically. You can enter the value manually.');
      openAddModal();
    } finally {
      setScanning(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || form.current_value === '' || saving) return;

    setSaving(true);
    try {
      const payload = {
        platform: form.platform,
        name: form.name.trim(),
        asset_type: form.asset_type,
        ticker: form.ticker.trim() || null,
        units: Number(form.units) || 0,
        invested_amount:
          form.invested_amount !== ''
            ? parseInt(form.invested_amount, 10) || 0
            : parseInt(form.current_value, 10) || 0,
        current_value: parseInt(form.current_value, 10) || 0,
        include_in_wedding: Boolean(form.include_in_wedding),
        notes: form.notes.trim()
      };

      if (editingId) {
        await apiPut(`/api/investments/${editingId}`, payload);
        toast.success('Investment updated');
      } else {
        await apiPost('/api/investments', payload);
        toast.success('Investment added to vault');
      }
      setModalOpen(false);
      if (onCelebrate) onCelebrate();
      await onRefresh();
    } catch (err) {
      toast.error(err.message || 'Failed to save investment');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncPrices = async () => {
    setSyncing(true);
    try {
      const res = await apiPost('/api/investments/sync-prices', {});
      if (res.syncedCount > 0) {
        toast.success(`Synced live prices for ${res.syncedCount} asset${res.syncedCount > 1 ? 's' : ''}`);
        await onRefresh();
      } else {
        toast.info('Add Gold, Stock (e.g. BBCA.JK), or Crypto (e.g. BTC) with units > 0 to auto-sync live prices.');
      }
    } catch (err) {
      toast.error(err.message || 'Live price sync unavailable right now');
    } finally {
      setSyncing(false);
    }
  };

  const handleDelete = async (inv) => {
    const ok = await confirm({
      title: `Remove "${inv.name}"?`,
      message: 'This investment pocket will be removed from your vault.',
      confirmText: 'Remove',
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/investments/${inv.id}`);
      toast.success('Investment removed');
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={scanInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleScreenshotScan}
      />

      {/* Portfolio Hero Card */}
      <div
        className="app-card p-5 space-y-4 relative overflow-hidden"
        style={{
          background: 'linear-gradient(145deg, var(--color-accent-light), var(--color-surface) 60%)'
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
              Couple Investment Vault
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mt-1 break-words">
              {displayAmount(summary.totalValue)}
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
              <span
                className={`font-semibold ${
                  summary.totalGain >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {summary.totalGain >= 0 ? '+' : ''}
                {displayAmount(summary.totalGain)} ({summary.gainPct >= 0 ? '+' : ''}
                {summary.gainPct}%)
              </span>
              <span className="text-zinc-500">•</span>
              <span className="text-zinc-300 flex items-center gap-1">
                <Heart className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--color-accent)' }} />
                {displayAmount(summary.weddingAllocatedValue)} for Wedding
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => scanInputRef.current?.click()}
              disabled={scanning}
              className="btn-secondary text-xs py-2 px-3 flex-1 sm:flex-none"
              title="Upload Bibit or Bareksa portfolio screenshot"
            >
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span>{scanning ? 'Scanning...' : 'Scan Bibit / Bareksa'}</span>
            </button>
            <button
              type="button"
              onClick={handleSyncPrices}
              disabled={syncing}
              className="btn-secondary text-xs py-2 px-3 flex-1 sm:flex-none"
              title="Sync live market prices for Gold, Stocks & Crypto"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
              <span>Live Prices</span>
            </button>
            <button
              type="button"
              onClick={() => openAddModal()}
              className="btn-primary text-xs py-2 px-3.5 flex-1 sm:flex-none"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Add Pocket</span>
            </button>
          </div>
        </div>

        {/* Platform Allocation Bar */}
        {summary.byPlatform.length > 0 && (
          <div className="pt-3 border-t border-white/[0.07] space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {summary.byPlatform.map((p) => (
                <span
                  key={p.name}
                  className="px-2.5 py-1 rounded-full bg-white/[0.06] text-zinc-200 font-medium"
                >
                  {p.name} · {p.percentage}%
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Pockets List */}
      {investments.length === 0 ? (
        <div className="app-card p-8 text-center space-y-3">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ background: 'var(--color-accent-light)', color: 'var(--color-accent)' }}
          >
            <TrendingUp className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="font-bold text-base text-white">Track Your Bibit, Bareksa & Gold</h3>
            <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
              Add your mutual fund pockets, scan a Bibit/Bareksa screenshot, or link Gold & Stocks with live market prices. Any pocket marked for Wedding automatically counts toward your Wedding Fund!
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button type="button" onClick={() => scanInputRef.current?.click()} className="btn-secondary text-xs">
              <Camera className="w-3.5 h-3.5" />
              Scan Screenshot
            </button>
            <button type="button" onClick={() => openAddModal()} className="btn-primary text-xs">
              <Plus className="w-3.5 h-3.5" />
              Add First Pocket
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
          {investments.map((inv) => {
            const gainPositive = inv.gain >= 0;
            return (
              <div key={inv.id} className="app-card p-4 flex flex-col justify-between gap-3 h-full min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="badge text-[10px]">{inv.platform}</span>
                      {inv.include_in_wedding && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-300">
                          <Heart className="w-2.5 h-2.5" style={{ color: 'var(--color-accent)' }} />
                          Wedding
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-sm text-white truncate mt-1.5">{inv.name}</h4>
                    <p className="text-[11px] text-zinc-500">
                      {inv.display_name || inv.username}
                      {inv.ticker ? ` · ${inv.ticker}` : ''}
                      {inv.units > 0 ? ` · ${inv.units} units` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(inv)}
                      className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                      aria-label="Edit investment"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(inv)}
                      className="p-2 rounded-xl text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      aria-label="Delete investment"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/[0.06] flex items-end justify-between gap-2">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">Current Value</span>
                    <span className="text-lg font-bold text-white">{displayAmount(inv.current_value)}</span>
                  </div>
                  <div className="text-right">
                    <span className={`text-xs font-semibold block ${gainPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {gainPositive ? '+' : ''}
                      {inv.gain_pct}%
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      Modal {displayAmount(inv.invested_amount)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Unified Proportional Add / Edit Investment Modal */}
      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">
                {editingId ? 'Update Investment Pocket' : 'Add Investment Pocket'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Platform</label>
                  <select
                    value={form.platform}
                    onChange={(e) => setForm({ ...form, platform: e.target.value })}
                    className="input-field text-xs"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Asset Type</label>
                  <select
                    value={form.asset_type}
                    onChange={(e) => setForm({ ...form, asset_type: e.target.value })}
                    className="input-field text-xs"
                  >
                    {ASSET_TYPES.map((a) => (
                      <option key={a.id} value={a.id}>{a.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">Pocket / Asset Name</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Bibit Dana Nikah (RDPU), Antam Gold, BBCA"
                  className="input-field text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Current Value (IDR)</label>
                  <input
                    type="number"
                    value={form.current_value}
                    onChange={(e) => setForm({ ...form, current_value: e.target.value })}
                    placeholder="e.g. 25000000"
                    className="input-field text-sm font-semibold"
                    min="0"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Total Invested / Modal (IDR)</label>
                  <input
                    type="number"
                    value={form.invested_amount}
                    onChange={(e) => setForm({ ...form, invested_amount: e.target.value })}
                    placeholder="Optional"
                    className="input-field text-sm"
                    min="0"
                  />
                </div>
              </div>

              {['gold', 'stock', 'crypto'].includes(form.asset_type) && (
                <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                      {form.asset_type === 'gold'
                        ? 'Grams Owned'
                        : form.asset_type === 'stock'
                        ? 'Shares (Lembar)'
                        : 'Coins Owned'}
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={form.units}
                      onChange={(e) => setForm({ ...form, units: e.target.value })}
                      placeholder="e.g. 10"
                      className="input-field text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                      {form.asset_type === 'gold' ? 'Symbol' : 'Ticker (for Live Sync)'}
                    </label>
                    <input
                      type="text"
                      value={form.asset_type === 'gold' ? 'XAU' : form.ticker}
                      onChange={(e) => setForm({ ...form, ticker: e.target.value })}
                      disabled={form.asset_type === 'gold'}
                      placeholder={form.asset_type === 'stock' ? 'e.g. BBCA.JK' : 'e.g. BTC'}
                      className="input-field text-xs"
                    />
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.include_in_wedding}
                  onChange={(e) => setForm({ ...form, include_in_wedding: e.target.checked })}
                  className="w-4 h-4 rounded"
                  style={{ accentColor: 'var(--color-accent)' }}
                />
                <span className="text-xs text-zinc-200">
                  Count this investment toward our <strong>Wedding Fund</strong> progress
                </span>
              </label>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-secondary flex-1 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary flex-1 text-xs disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Pocket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
