import { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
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
import { useLanguage } from '../i18n';

const PLATFORMS = ['Bibit', 'Bareksa', 'Stockbit', 'Ajaib', 'Pegadaian', 'Deposito', 'Pluang', 'Other'];

const formatRp = (n) => `Rp ${Math.round(Number(n || 0)).toLocaleString('id-ID')}`;

export default function InvestmentVault({ investmentsData, hideBalance, onRefresh, onCelebrate }) {
  const { toast, confirm } = useUi();
  const { lang, tr } = useLanguage();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const scanInputRef = useRef(null);

  const assetTypes = [
    { id: 'mutual_fund', label: tr('Mutual Fund', 'Reksa Dana') },
    { id: 'gold', label: tr('Gold (Gram — Live Sync)', 'Emas (Gram — Sinkron Langsung)') },
    { id: 'stock', label: tr('Stocks (Ticker — Live Sync)', 'Saham (Ticker — Sinkron Langsung)') },
    { id: 'crypto', label: tr('Crypto (Symbol — Live Sync)', 'Kripto (Simbol — Sinkron Langsung)') },
    { id: 'deposit', label: tr('Time Deposit / Bank', 'Deposito / Bank') },
    { id: 'other', label: tr('Other Asset', 'Aset Lainnya') }
  ];

  const getPlatformLabel = (p) => {
    if (p === 'Deposito') return tr('Time Deposit', 'Deposito');
    if (p === 'Other') return tr('Other', 'Lainnya');
    return p;
  };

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
    toast.info(tr('Scanning Bibit / Bareksa screenshot...', 'Memindai tangkapan layar Bibit / Bareksa...'));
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
        name: tr('{platform} Portfolio', 'Portofolio {platform}', { platform: detectedPlatform }),
        asset_type: detectedPlatform === 'Pegadaian' ? 'gold' : 'mutual_fund',
        current_value: largestAmount > 0 ? largestAmount : '',
        invested_amount: largestAmount > 0 ? largestAmount : '',
        include_in_wedding: true
      });

      if (largestAmount > 0) {
        toast.success(
          tr(
            'Detected {platform}: {amount}. Confirm details to save.',
            'Terdeteksi {platform}: {amount}. Konfirmasi detail untuk menyimpan.',
            { platform: detectedPlatform, amount: formatRp(largestAmount) }
          )
        );
      } else {
        toast.info(
          tr(
            'Screenshot scanned ({platform}). Enter your latest balance below.',
            'Tangkapan layar dipindai ({platform}). Masukkan saldo terbaru di bawah.',
            { platform: detectedPlatform }
          )
        );
      }
    } catch {
      toast.error(
        tr(
          'Could not read screenshot automatically. You can enter the value manually.',
          'Tidak dapat membaca tangkapan layar secara otomatis. Kamu bisa mengisi nilainya secara manual.'
        )
      );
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
        toast.success(tr('Investment updated', 'Investasi diperbarui'));
      } else {
        await apiPost('/api/investments', payload);
        toast.success(tr('Investment added to vault', 'Investasi ditambahkan ke brankas'));
      }
      setModalOpen(false);
      if (onCelebrate) onCelebrate();
      await onRefresh();
    } catch (err) {
      toast.error(err.message || tr('Failed to save investment', 'Gagal menyimpan investasi'));
    } finally {
      setSaving(false);
    }
  };

  const handleSyncPrices = async () => {
    setSyncing(true);
    try {
      const res = await apiPost('/api/investments/sync-prices', {});
      if (res.syncedCount > 0) {
        toast.success(
          res.syncedCount > 1
            ? tr(
                'Synced live prices for {count} assets',
                'Harga pasar langsung disinkronkan untuk {count} aset',
                { count: res.syncedCount }
              )
            : tr(
                'Synced live price for {count} asset',
                'Harga pasar langsung disinkronkan untuk {count} aset',
                { count: res.syncedCount }
              )
        );
        await onRefresh();
      } else {
        toast.info(
          tr(
            'Add Gold, Stock (e.g. BBCA.JK), or Crypto (e.g. BTC) with units > 0 to auto-sync live prices.',
            'Tambahkan Emas, Saham (cth. BBCA.JK), atau Kripto (cth. BTC) dengan unit > 0 untuk sinkronisasi harga otomatis.'
          )
        );
      }
    } catch (err) {
      toast.error(err.message || tr('Live price sync unavailable right now', 'Sinkronisasi harga langsung tidak tersedia saat ini'));
    } finally {
      setSyncing(false);
    }
  };

  const handleDelete = async (inv) => {
    const ok = await confirm({
      title: tr('Remove "{name}"?', 'Hapus "{name}"?', { name: inv.name }),
      message: tr('This investment pocket will be removed from your vault.', 'Kantong investasi ini akan dihapus dari brankasmu.'),
      confirmText: tr('Remove', 'Hapus'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/investments/${inv.id}`);
      toast.success(tr('Investment removed', 'Investasi dihapus'));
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
              {tr('Couple Investment Vault', 'Brankas Investasi Pasangan')}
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
                {displayAmount(summary.weddingAllocatedValue)} {tr('for Wedding', 'untuk Pernikahan')}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => scanInputRef.current?.click()}
              disabled={scanning}
              className="btn-secondary text-xs py-2 px-3 flex-1 sm:flex-none"
              title={tr('Upload Bibit or Bareksa portfolio screenshot', 'Unggah tangkapan layar portofolio Bibit atau Bareksa')}
            >
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span>{scanning ? tr('Scanning...', 'Memindai...') : tr('Scan Bibit / Bareksa', 'Pindai Bibit / Bareksa')}</span>
            </button>
            <button
              type="button"
              onClick={handleSyncPrices}
              disabled={syncing}
              className="btn-secondary text-xs py-2 px-3 flex-1 sm:flex-none"
              title={tr('Sync live market prices for Gold, Stocks & Crypto', 'Sinkronkan harga pasar langsung untuk Emas, Saham & Kripto')}
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
              <span>{tr('Live Prices', 'Harga Langsung')}</span>
            </button>
            <button
              type="button"
              onClick={() => openAddModal()}
              className="btn-primary text-xs py-2 px-3.5 flex-1 sm:flex-none"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Add Pocket', 'Tambah Kantong')}</span>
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
                  {getPlatformLabel(p.name)} · {p.percentage}%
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
            <h3 className="font-bold text-base text-white">
              {tr('Track Your Bibit, Bareksa & Gold', 'Pantau Bibit, Bareksa & Emas Kalian')}
            </h3>
            <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
              {tr(
                'Add your mutual fund pockets, scan a Bibit/Bareksa screenshot, or link Gold & Stocks with live market prices. Any pocket marked for Wedding automatically counts toward your Wedding Fund!',
                'Tambahkan kantong reksa dana, pindai tangkapan layar Bibit/Bareksa, atau hubungkan Emas & Saham dengan harga pasar langsung. Kantong yang ditandai untuk Pernikahan otomatis terhitung ke Dana Pernikahan!'
              )}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button type="button" onClick={() => scanInputRef.current?.click()} className="btn-secondary text-xs">
              <Camera className="w-3.5 h-3.5" />
              {tr('Scan Screenshot', 'Pindai Tangkapan Layar')}
            </button>
            <button type="button" onClick={() => openAddModal()} className="btn-primary text-xs">
              <Plus className="w-3.5 h-3.5" />
              {tr('Add First Pocket', 'Tambah Kantong Pertama')}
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
                      <span className="badge text-[10px]">{getPlatformLabel(inv.platform)}</span>
                      {inv.include_in_wedding && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-300">
                          <Heart className="w-2.5 h-2.5" style={{ color: 'var(--color-accent)' }} />
                          {tr('Wedding', 'Pernikahan')}
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-sm text-white truncate mt-1.5">{inv.name}</h4>
                    <p className="text-[11px] text-zinc-500">
                      {inv.display_name || inv.username}
                      {inv.ticker ? ` · ${inv.ticker}` : ''}
                      {inv.units > 0 ? ` · ${inv.units} ${tr('units', 'unit')}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(inv)}
                      className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                      aria-label={tr('Edit investment', 'Ubah investasi')}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(inv)}
                      className="p-2 rounded-xl text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      aria-label={tr('Delete investment', 'Hapus investasi')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/[0.06] flex items-end justify-between gap-2">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">
                      {tr('Current Value', 'Nilai Saat Ini')}
                    </span>
                    <span className="text-lg font-bold text-white">{displayAmount(inv.current_value)}</span>
                  </div>
                  <div className="text-right">
                    <span className={`text-xs font-semibold block ${gainPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {gainPositive ? '+' : ''}
                      {inv.gain_pct}%
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      {tr('Invested', 'Modal')} {displayAmount(inv.invested_amount)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Unified Proportional Add / Edit Investment Modal */}
      {modalOpen && createPortal(
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">
                {editingId
                  ? tr('Update Investment Pocket', 'Ubah Kantong Investasi')
                  : tr('Add Investment Pocket', 'Tambah Kantong Investasi')}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={tr('Close', 'Tutup')}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Platform', 'Platform')}
                  </label>
                  <select
                    value={form.platform}
                    onChange={(e) => setForm({ ...form, platform: e.target.value })}
                    className="input-field text-xs"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>{getPlatformLabel(p)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Asset Type', 'Jenis Aset')}
                  </label>
                  <select
                    value={form.asset_type}
                    onChange={(e) => setForm({ ...form, asset_type: e.target.value })}
                    className="input-field text-xs"
                  >
                    {assetTypes.map((a) => (
                      <option key={a.id} value={a.id}>{a.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {tr('Pocket / Asset Name', 'Nama Kantong / Aset')}
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={tr('e.g. Wedding Mutual Fund, Antam Gold, BBCA', 'cth. Bibit Dana Nikah (RDPU), Emas Antam, BBCA')}
                  className="input-field text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Current Value (IDR)', 'Nilai Saat Ini (Rp)')}
                  </label>
                  <input
                    type="number"
                    value={form.current_value}
                    onChange={(e) => setForm({ ...form, current_value: e.target.value })}
                    placeholder={tr('e.g. 25000000', 'cth. 25000000')}
                    className="input-field text-sm font-semibold"
                    min="0"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Total Invested (IDR)', 'Total Modal (Rp)')}
                  </label>
                  <input
                    type="number"
                    value={form.invested_amount}
                    onChange={(e) => setForm({ ...form, invested_amount: e.target.value })}
                    placeholder={tr('Optional', 'Opsional')}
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
                        ? tr('Grams Owned', 'Jumlah Gram')
                        : form.asset_type === 'stock'
                        ? tr('Shares Owned', 'Jumlah Lembar Saham')
                        : tr('Coins Owned', 'Jumlah Koin')}
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={form.units}
                      onChange={(e) => setForm({ ...form, units: e.target.value })}
                      placeholder={tr('e.g. 10', 'cth. 10')}
                      className="input-field text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                      {form.asset_type === 'gold'
                        ? tr('Symbol', 'Simbol')
                        : tr('Ticker (for Live Sync)', 'Ticker (untuk Sinkron Langsung)')}
                    </label>
                    <input
                      type="text"
                      value={form.asset_type === 'gold' ? 'XAU' : form.ticker}
                      onChange={(e) => setForm({ ...form, ticker: e.target.value })}
                      disabled={form.asset_type === 'gold'}
                      placeholder={
                        form.asset_type === 'stock'
                          ? tr('e.g. BBCA.JK', 'cth. BBCA.JK')
                          : tr('e.g. BTC', 'cth. BTC')
                      }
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
                  {lang === 'id' ? (
                    <>Hitung investasi ini dalam progres <strong>Dana Pernikahan</strong> kita</>
                  ) : (
                    <>Count this investment toward our <strong>Wedding Fund</strong> progress</>
                  )}
                </span>
              </label>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-secondary flex-1 text-xs"
                >
                  {tr('Cancel', 'Batal')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary flex-1 text-xs disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  {saving
                    ? tr('Saving...', 'Menyimpan...')
                    : editingId
                    ? tr('Save Changes', 'Simpan Perubahan')
                    : tr('Add Pocket', 'Tambah Kantong')}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
