import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import CategoryPickerModal, { getCategoryColor, getCategoryLabel } from './CategoryPickerModal';
import { apiPost } from '../hooks/useApi';
import { useLanguage } from '../i18n';

export default function FinanceForm({ onEntryCreated, onCancel, defaultSplitType = 'personal', asModal = true }) {
  const { lang, tr } = useLanguage();
  const [type, setType] = useState('expense'); // 'expense' | 'income' | 'debt'
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Food');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [splitType, setSplitType] = useState(defaultSplitType || 'personal');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);

  useEffect(() => {
    if (type === 'income') setCategory('Salary');
    else if (type === 'debt') setCategory('Loan Payment');
    else setCategory('Food');
  }, [type]);

  const adjustDate = (days) => {
    const current = new Date(date);
    current.setDate(current.getDate() + days);
    setDate(current.toISOString().split('T')[0]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!amount || loading) return;

    const amountInt = parseInt(amount, 10);
    if (isNaN(amountInt) || amountInt < 1) {
      setError(tr('Amount must be a positive number', 'Nominal harus berupa angka positif'));
      return;
    }

    setLoading(true);
    setError('');

    try {
      const backendType = type === 'income' ? 'income' : 'expense';
      const data = await apiPost('/api/finance', {
        amount: amountInt,
        type: backendType,
        category,
        note: (note || '').trim(),
        date,
        split_type: splitType
      });

      setAmount('');
      setNote('');
      if (onEntryCreated) onEntryCreated(data.entry);
    } catch (err) {
      setError(err.message || tr('Failed to save transaction', 'Gagal menyimpan transaksi'));
    } finally {
      setLoading(false);
    }
  };

  const content = (
    <div className={asModal ? 'modal-sheet space-y-4' : 'app-card p-5 sm:p-6 space-y-4'} onClick={(e) => e.stopPropagation()}>
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
        <div>
          <h3 className="text-base font-bold text-white">{tr('New Transaction', 'Transaksi Baru')}</h3>
          <p className="text-[11px] text-zinc-500">
            {tr('Record personal or shared couple cashflow', 'Catat arus kas pribadi atau bersama pasangan')}
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
            aria-label={tr('Close', 'Tutup')}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {/* Type Toggle */}
        <div className="grid grid-cols-3 rounded-xl p-1 bg-black/35 border border-white/[0.08] gap-1">
          {[
            { id: 'expense', label: tr('Expense', 'Pengeluaran') },
            { id: 'income', label: tr('Income', 'Pemasukan') },
            { id: 'debt', label: tr('Debt / Loan', 'Utang / Cicilan') }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setType(tab.id)}
              className={`py-2 text-xs font-semibold rounded-lg transition-all ${
                type === tab.id ? 'text-[#0b0a0e] shadow-sm' : 'text-zinc-400 hover:text-white'
              }`}
              style={type === tab.id ? { background: 'var(--color-accent)' } : undefined}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Amount Input */}
        <div className="app-card-elevated px-4 py-3.5 flex items-center gap-3">
          <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-white/[0.06] text-zinc-300">
            {tr('IDR', 'Rp')}
          </span>
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            className="w-full bg-transparent text-2xl sm:text-3xl font-bold text-white focus:outline-none placeholder-zinc-600"
            min="1"
            required
            autoFocus
          />
        </div>

        {/* Category & Split side-by-side on sm+ */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setShowCategoryPicker(true)}
            className="app-card-elevated p-3 text-left flex items-center justify-between hover:border-white/20 transition-colors"
          >
            <div className="min-w-0">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500 block">
                {tr('Category', 'Kategori')}
              </span>
              <div className="flex items-center gap-2 mt-1">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: getCategoryColor(category) }}
                />
                <span className="text-xs font-semibold text-white truncate">
                  {getCategoryLabel(category, lang)}
                </span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
          </button>

          <div className="app-card-elevated p-3 flex flex-col justify-between">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500 block mb-1.5">
              {tr('Split Mode', 'Mode Pembagian')}
            </span>
            <div className="grid grid-cols-2 rounded-lg p-0.5 bg-black/35 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setSplitType('personal')}
                className={`py-1 rounded text-[11px] font-semibold transition-all ${
                  splitType === 'personal' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {tr('Personal', 'Pribadi')}
              </button>
              <button
                type="button"
                onClick={() => setSplitType('shared')}
                className={`py-1 rounded text-[11px] font-semibold transition-all ${
                  splitType === 'shared' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {tr('Shared', 'Bersama')}
              </button>
            </div>
          </div>
        </div>

        {/* Date Row */}
        <div className="app-card-elevated px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500 block">
              {tr('Date', 'Tanggal')}
            </span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer mt-0.5"
            />
          </div>
          <div className="flex items-center gap-1 bg-black/30 rounded-lg p-1 border border-white/[0.06]">
            <button
              type="button"
              onClick={() => adjustDate(-1)}
              className="w-6 h-6 rounded hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
              aria-label={tr('Previous day', 'Hari sebelumnya')}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setDate(new Date().toISOString().split('T')[0])}
              className="px-2 py-0.5 text-[10px] font-semibold text-zinc-300 hover:bg-white/10 rounded"
            >
              {tr('Today', 'Hari Ini')}
            </button>
            <button
              type="button"
              onClick={() => adjustDate(1)}
              className="w-6 h-6 rounded hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
              aria-label={tr('Next day', 'Hari berikutnya')}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Note */}
        <div>
          <label className="text-[11px] font-medium text-zinc-400 block mb-1">
            {tr('Note (optional)', 'Catatan (opsional)')}
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={tr('e.g. Dinner date, Groceries, Monthly savings', 'cth. Makan malam, Belanja bulanan, Tabungan rutin')}
            className="input-field text-xs"
            maxLength={250}
          />
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="flex gap-2.5 pt-1">
          {onCancel && (
            <button type="button" onClick={onCancel} className="btn-secondary flex-1 text-xs">
              {tr('Cancel', 'Batal')}
            </button>
          )}
          <button
            type="submit"
            disabled={!amount || loading}
            className="btn-primary flex-1 text-xs disabled:opacity-50"
          >
            {loading ? tr('Saving...', 'Menyimpan...') : tr('Save Transaction', 'Simpan Transaksi')}
          </button>
        </div>
      </form>

      <CategoryPickerModal
        isOpen={showCategoryPicker}
        activeTab={type}
        selectedCategory={category}
        onSelect={(catName) => setCategory(catName)}
        onClose={() => setShowCategoryPicker(false)}
      />
    </div>
  );

  if (asModal) {
    return createPortal(
      <div className="modal-overlay" onClick={onCancel}>
        {content}
      </div>,
      document.body
    );
  }
  return content;
}
