import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2, X, Check, Gift, ArrowRight } from 'lucide-react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { apiPost, apiDelete } from '../hooks/useApi';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';
import BudgetCustomizer from './BudgetCustomizer';

const formatRp = (n) => `Rp ${Math.round(Number(n || 0)).toLocaleString('id-ID')}`;

const INCOME_CATEGORIES = ['Setoran Hafi', 'Setoran Lila', 'Bantuan Keluarga', 'Bonus / THR', 'Hasil Investasi', 'Other Income'];
const EXPENSE_CATEGORIES = ['Lamaran', 'Seserahan & Mahar', 'Cincin', 'Venue / Gedung', 'Catering', 'Dekorasi', 'MUA & Busana', 'Foto & Video', 'Undangan & Souvenir', 'Admin / KUA', 'Other'];
const CHART_COLORS = ['#f472b6', '#a78bfa', '#34d399', '#fbbf24', '#38bdf8', '#fb7185', '#f97316', '#94a3b8'];

function getFinanceCategoryLabel(cat, tr) {
  const map = {
    'Setoran Hafi': tr("Hafi's Deposit", 'Setoran Hafi'),
    'Setoran Lila': tr("Lila's Deposit", 'Setoran Lila'),
    'Bantuan Keluarga': tr('Family Support', 'Bantuan Keluarga'),
    'Bonus / THR': tr('Bonus / Holiday Allowance', 'Bonus / THR'),
    'Hasil Investasi': tr('Investment Returns', 'Hasil Investasi'),
    'Other Income': tr('Other Income', 'Pemasukan Lainnya'),
    'Lamaran': tr('Engagement', 'Lamaran'),
    'Seserahan & Mahar': tr('Gifts & Dowry', 'Seserahan & Mahar'),
    'Seserahan': tr('Planner / Gifts', 'Seserahan'),
    'Cincin': tr('Rings', 'Cincin'),
    'Venue / Gedung': tr('Venue / Hall', 'Lokasi / Gedung'),
    'Catering': tr('Catering', 'Katering'),
    'Dekorasi': tr('Decoration', 'Dekorasi'),
    'MUA & Busana': tr('Makeup & Attire', 'MUA & Busana'),
    'Foto & Video': tr('Photo & Video', 'Foto & Video'),
    'Undangan & Souvenir': tr('Invitations & Favors', 'Undangan & Souvenir'),
    'Admin / KUA': tr('Legal / Ceremony Admin', 'Admin / KUA'),
    'Entertainment': tr('Entertainment', 'Hiburan'),
    'Vendor': tr('Vendor', 'Vendor'),
    'Other': tr('Other', 'Lainnya')
  };
  return map[cat] || cat;
}

export default function WeddingFinanceTab({
  financeData,
  budgetData,
  seserahanData,
  savings,
  onRefresh,
  onCelebrate,
  onOpenSeserahan
}) {
  const { toast, confirm } = useUi();
  const { t, tr } = useLanguage();
  const [phaseFilter, setPhaseFilter] = useState('all'); // 'all' | 'lamaran' | 'wedding' | 'income' | 'expense'
  const [showTxModal, setShowTxModal] = useState(false);

  const [txForm, setTxForm] = useState({
    type: 'income',
    event_phase: 'lamaran',
    category: 'Setoran Hafi',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    note: ''
  });

  const transactions = financeData?.transactions || [];
  const summary = financeData?.summary || {
    totalIncome: 0,
    totalExpense: 0,
    netBalance: 0,
    lamaranSpent: 0,
    weddingSpent: 0,
    expensePctOfIncome: 0,
    savedPctOfIncome: 0,
    contributionByUser: [],
    expenseByCategory: []
  };

  const sesSummary = seserahanData?.summary || {
    overall: { totalItems: 0, checkedItems: 0, totalPlanned: 0, totalActual: 0, remainingNeeded: 0, progressPct: 0 },
    lamaran: { totalItems: 0, checkedItems: 0, totalPlanned: 0 },
    wedding: { totalItems: 0, checkedItems: 0, totalPlanned: 0 }
  };

  const cashflowPieData =
    summary.totalIncome > 0 || summary.totalExpense > 0
      ? [
          { name: t('budget.expense'), value: summary.totalExpense, color: '#fb7185' },
          { name: t('budget.cashLeft'), value: Math.max(0, summary.totalIncome - summary.totalExpense), color: '#34d399' }
        ].filter((d) => d.value > 0)
      : [];

  const filteredTx = transactions.filter((tx) => {
    if (phaseFilter === 'lamaran') return tx.event_phase === 'lamaran';
    if (phaseFilter === 'wedding') return tx.event_phase === 'wedding';
    if (phaseFilter === 'income') return tx.type === 'income';
    if (phaseFilter === 'expense') return tx.type === 'expense';
    return true;
  });

  const handleAddTx = async (e) => {
    e.preventDefault();
    const amt = parseInt(txForm.amount, 10);
    if (!amt || amt <= 0) return;
    try {
      await apiPost('/api/wedding/finance', {
        ...txForm,
        amount: amt
      });
      setShowTxModal(false);
      setTxForm({
        type: 'income',
        event_phase: 'lamaran',
        category: 'Setoran Hafi',
        amount: '',
        date: new Date().toISOString().split('T')[0],
        note: ''
      });
      toast.success(
        txForm.type === 'income'
          ? tr('Wedding deposit recorded!', 'Setoran pernikahan dicatat!')
          : tr('Wedding expense recorded!', 'Pengeluaran pernikahan dicatat!')
      );
      if (txForm.type === 'income' && onCelebrate) onCelebrate();
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeleteTx = async (id) => {
    const ok = await confirm({
      title: tr('Delete wedding transaction?', 'Hapus transaksi pernikahan?'),
      message: tr('This entry will be removed from your separate wedding budget.', 'Catatan ini akan dihapus dari buku kas khusus pernikahan.'),
      confirmText: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/finance/${id}`);
      toast.success(tr('Transaction deleted', 'Transaksi dihapus'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const phaseFilterLabels = {
    all: t('common.all'),
    lamaran: t('seserahan.phaseLamaran'),
    wedding: t('seserahan.phaseWedding'),
    income: t('budget.income'),
    expense: t('budget.expense')
  };

  return (
    <div className="space-y-4">
      {/* Header Banner — Separate from Daily Finance */}
      <div className="app-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-white/[0.07]">
          <div>
            <span className="badge text-[10px] mb-1">{t('budget.cashflowBadge')}</span>
            <h3 className="text-base font-bold text-white">{t('budget.cashflowTitle')}</h3>
            <p className="text-[11px] text-zinc-500">{t('budget.cashflowDesc')}</p>
          </div>
          <button
            type="button"
            onClick={() => setShowTxModal(true)}
            className="btn-primary text-xs py-2 px-3.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('budget.addEntry')}</span>
          </button>
        </div>

        {/* Proportional 3-Metric Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5 text-xs">
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">{t('budget.income')}</span>
            <span className="text-sm font-bold text-emerald-400 tabular-nums whitespace-nowrap">
              {formatRp(summary.totalIncome)}
            </span>
          </div>
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">{t('budget.expense')}</span>
            <span className="text-sm font-bold text-rose-400 tabular-nums whitespace-nowrap">
              {formatRp(summary.totalExpense)}
            </span>
          </div>
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">{t('budget.cashLeft')}</span>
            <span className="text-sm font-bold text-white tabular-nums whitespace-nowrap">
              {formatRp(summary.netBalance)}
            </span>
          </div>
        </div>

        {/* Customizable Lamaran & Wedding Budgets + Optional Per-Item Breakdown */}
        <BudgetCustomizer
          budgetData={budgetData}
          savings={savings}
          lamaranSpent={summary.lamaranSpent}
          weddingSpent={summary.weddingSpent}
          onRefresh={onRefresh}
        />
      </div>

      {/* Visual Percentage Diagrams Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        {/* Diagram 1: Income vs Expense % Donut */}
        <div className="app-card p-5 flex flex-col justify-between gap-3 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                {tr('Income vs Expense %', 'Persentase Pemasukan vs Pengeluaran')}
              </h4>
              <p className="text-[11px] text-zinc-500">
                {tr('Ratio of wedding spending to deposits', 'Rasio pengeluaran terhadap setoran pernikahan')}
              </p>
            </div>
            <span className="badge text-[10px] shrink-0">
              {summary.savedPctOfIncome}% {t('wedding.saved')}
            </span>
          </div>

          {cashflowPieData.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-10">{t('budget.noTx')}</p>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="w-32 h-32 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={cashflowPieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={36}
                      outerRadius={56}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {cashflowPieData.map((d, i) => (
                        <Cell key={i} fill={d.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(v) => [formatRp(v)]}
                      contentStyle={{ backgroundColor: '#141219', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '10px', fontSize: '11px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full flex-1 min-w-0 space-y-2.5 text-xs">
                <div className="space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-300 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-400 shrink-0" />
                      {t('common.spent')}
                    </span>
                    <span className="font-bold text-rose-400 tabular-nums">{summary.expensePctOfIncome}%</span>
                  </div>
                  <p className="text-[11px] text-zinc-500 pl-4 truncate tabular-nums">{formatRp(summary.totalExpense)}</p>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-300 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
                      {t('common.remaining')}
                    </span>
                    <span className="font-bold text-emerald-400 tabular-nums">{summary.savedPctOfIncome}%</span>
                  </div>
                  <p className="text-[11px] text-zinc-500 pl-4 truncate tabular-nums">{formatRp(Math.max(0, summary.netBalance))}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Diagram 2: Expense Category % Breakdown */}
        <div className="app-card p-5 flex flex-col justify-between gap-3 min-w-0">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
              {tr('Expense Breakdown %', 'Rincian Pengeluaran %')}
            </h4>
            <p className="text-[11px] text-zinc-500">
              {tr('Where your engagement & wedding funds go', 'Alokasi dana lamaran & pernikahan kalian')}
            </p>
          </div>

          {summary.expenseByCategory.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-10">{t('budget.noTx')}</p>
          ) : (
            <div className="space-y-2.5">
              {summary.expenseByCategory.slice(0, 5).map((cat, idx) => (
                <div key={cat.name} className="space-y-1 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-200 font-medium truncate">{getFinanceCategoryLabel(cat.name, tr)}</span>
                    <span className="text-zinc-400 shrink-0 tabular-nums">
                      <strong className="text-white">{cat.percentage}%</strong> · {formatRp(cat.value)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${cat.percentage}%`,
                        backgroundColor: CHART_COLORS[idx % CHART_COLORS.length]
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Hafi vs Lila Contribution Share % Card */}
      {summary.contributionByUser.length > 0 && (
        <div className="app-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                {tr('Couple Contribution Share', 'Porsi Kontribusi Pasangan')}
              </h4>
              <p className="text-[11px] text-zinc-500">
                {tr('Percentage of wedding deposits contributed together', 'Persentase setoran dana pernikahan bersama')}
              </p>
            </div>
            <span className="text-xs font-bold text-white shrink-0 tabular-nums">{formatRp(summary.totalIncome)}</span>
          </div>

          <div className="h-3 rounded-full bg-white/[0.06] overflow-hidden flex">
            {summary.contributionByUser.map((c, idx) => (
              <div
                key={c.name}
                style={{
                  width: `${c.percentage}%`,
                  backgroundColor: idx === 0 ? '#f472b6' : '#a78bfa'
                }}
                className="h-full transition-all duration-300"
              />
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {summary.contributionByUser.map((c, idx) => (
              <div key={c.name} className="app-card-elevated p-3 flex items-center justify-between gap-2 min-w-0">
                <span className="text-zinc-300 font-medium flex items-center gap-2 truncate">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: idx === 0 ? '#f472b6' : '#a78bfa' }}
                  />
                  {c.name}
                </span>
                <span className="font-bold text-white shrink-0 ml-2 tabular-nums">{c.percentage}%</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Link Card to Dedicated Seserahan Planner */}
      <div className="app-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-white/[0.06] flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5" style={{ color: 'var(--color-accent)' }} />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-zinc-100">{t('seserahan.title')}</h4>
            <p className="text-[11px] text-zinc-400 tabular-nums truncate">
              {t('seserahan.phaseLamaran')}: {formatRp(sesSummary.lamaran.totalPlanned)} · {t('seserahan.phaseWedding')}: {formatRp(sesSummary.wedding.totalPlanned)}
            </p>
          </div>
        </div>
        {onOpenSeserahan && (
          <button
            type="button"
            onClick={onOpenSeserahan}
            className="btn-secondary text-xs py-2 px-3.5 shrink-0"
          >
            <span>{t('wedding.tabSeserahan')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Wedding Transactions Ledger */}
      <div className="app-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">{t('budget.ledger')}</h4>
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
            {['all', 'lamaran', 'wedding', 'income', 'expense'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setPhaseFilter(f)}
                className={`chip text-[11px] ${phaseFilter === f ? 'chip-active' : ''}`}
              >
                {phaseFilterLabels[f]}
              </button>
            ))}
          </div>
        </div>

        {filteredTx.length === 0 ? (
          <p className="text-center py-6 text-xs text-zinc-500">{t('budget.noTx')}</p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {filteredTx.map((tx) => (
              <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-white truncate">{getFinanceCategoryLabel(tx.category, tr)}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.07] text-zinc-300">
                      {tx.event_phase === 'lamaran' ? t('seserahan.phaseLamaran') : t('seserahan.phaseWedding')}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 truncate">
                    {tx.note || (tx.type === 'income' ? t('budget.income') : t('budget.expense'))} · {tx.date} · {tx.display_name || tx.username}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`font-bold tabular-nums whitespace-nowrap ${tx.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {tx.type === 'income' ? '+' : '-'} {formatRp(tx.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteTx(tx.id)}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                    aria-label={tr('Delete wedding entry', 'Hapus catatan pernikahan')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Wedding Income / Expense Modal (Portaled above nav) */}
      {showTxModal && createPortal(
        <div className="modal-overlay" onClick={() => setShowTxModal(false)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">{t('budget.addEntry')}</h3>
              <button
                type="button"
                onClick={() => setShowTxModal(false)}
                className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddTx} className="space-y-3">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/35 border border-white/[0.08]">
                {['income', 'expense'].map((tp) => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() =>
                      setTxForm((prev) => ({
                        ...prev,
                        type: tp,
                        category: tp === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0]
                      }))
                    }
                    className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                      txForm.type === tp ? 'text-[#0b0a0e]' : 'text-zinc-400 hover:text-white'
                    }`}
                    style={txForm.type === tp ? { background: 'var(--color-accent)' } : undefined}
                  >
                    {tp === 'income' ? tr('Income / Deposit', 'Pemasukan / Setoran') : tr('Expense / Outflow', 'Pengeluaran / Keluar')}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Event Phase', 'Tahap Acara')}
                  </label>
                  <select
                    value={txForm.event_phase}
                    onChange={(e) => setTxForm({ ...txForm, event_phase: e.target.value })}
                    className="input-field text-xs"
                  >
                    <option value="lamaran">{t('seserahan.phaseLamaran')}</option>
                    <option value="wedding">{tr('Wedding (Ceremony & Reception)', 'Pernikahan (Akad & Resepsi)')}</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">{t('budget.category')}</label>
                  <select
                    value={txForm.category}
                    onChange={(e) => setTxForm({ ...txForm, category: e.target.value })}
                    className="input-field text-xs"
                  >
                    {(txForm.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                      <option key={c} value={c}>{getFinanceCategoryLabel(c, tr)}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Amount (IDR)', 'Nominal (Rp)')}
                  </label>
                  <input
                    type="number"
                    value={txForm.amount}
                    onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })}
                    placeholder={tr('e.g. 2500000', 'cth. 2500000')}
                    className="input-field text-sm font-semibold tabular-nums"
                    min="1"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Date', 'Tanggal')}
                  </label>
                  <input
                    type="date"
                    value={txForm.date}
                    onChange={(e) => setTxForm({ ...txForm, date: e.target.value })}
                    className="input-field text-xs"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {t('common.notes')} ({t('common.optional')})
                </label>
                <input
                  type="text"
                  value={txForm.note}
                  onChange={(e) => setTxForm({ ...txForm, note: e.target.value })}
                  placeholder={tr('e.g. Engagement decor deposit, December savings', 'cth. DP Dekor Lamaran, Setoran Desember')}
                  className="input-field text-xs"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button type="button" onClick={() => setShowTxModal(false)} className="btn-secondary flex-1 text-xs">
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn-primary flex-1 text-xs">
                  <Check className="w-3.5 h-3.5" />
                  <span>{t('common.save')}</span>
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
