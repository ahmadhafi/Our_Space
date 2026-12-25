import { useState } from 'react';
import { Plus, Trash2, X, Check, Sparkles } from 'lucide-react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { apiPost, apiPut, apiDelete } from '../hooks/useApi';
import { useUi } from './UiProvider';

const formatRp = (n) => `Rp ${Math.round(Number(n || 0)).toLocaleString('id-ID')}`;

const INCOME_CATEGORIES = ['Setoran Hafi', 'Setoran Lila', 'Bantuan Keluarga', 'Bonus / THR', 'Hasil Investasi', 'Other Income'];
const EXPENSE_CATEGORIES = ['Lamaran', 'Seserahan & Mahar', 'Cincin', 'Venue / Gedung', 'Catering', 'Dekorasi', 'MUA & Busana', 'Foto & Video', 'Undangan & Souvenir', 'Admin / KUA', 'Other'];
const CHART_COLORS = ['#f472b6', '#a78bfa', '#34d399', '#fbbf24', '#38bdf8', '#fb7185', '#f97316', '#94a3b8'];

const SESERAHAN_STATUS = {
  planned: { label: 'Planned', cls: 'bg-zinc-500/20 text-zinc-300' },
  bought: { label: 'Bought', cls: 'bg-amber-500/15 text-amber-300' },
  wrapped: { label: 'Wrapped', cls: 'bg-emerald-500/15 text-emerald-300' }
};

export default function WeddingFinanceTab({ financeData, seserahanItems, savings, onRefresh, onCelebrate }) {
  const { toast, confirm } = useUi();
  const [phaseFilter, setPhaseFilter] = useState('all'); // 'all' | 'lamaran' | 'wedding' | 'income' | 'expense'
  const [showTxModal, setShowTxModal] = useState(false);
  const [showSeserahanModal, setShowSeserahanModal] = useState(false);
  const [seedingSeserahan, setSeedingSeserahan] = useState(false);

  const [txForm, setTxForm] = useState({
    type: 'income',
    event_phase: 'lamaran',
    category: 'Setoran Hafi',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    note: ''
  });

  const [sesForm, setSesForm] = useState({
    item_name: '',
    category: 'Seserahan',
    estimated_price: '',
    actual_price: ''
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

  const lamaranBudget = Number(savings?.lamaranBudget || 0);
  const weddingBudget = Number(savings?.weddingBudget || 0);
  const lamaranPct = lamaranBudget > 0 ? Math.min(100, Math.round((summary.lamaranSpent / lamaranBudget) * 100)) : 0;
  const weddingPct = weddingBudget > 0 ? Math.min(100, Math.round((summary.weddingSpent / weddingBudget) * 100)) : 0;

  const cashflowPieData =
    summary.totalIncome > 0 || summary.totalExpense > 0
      ? [
          { name: 'Expense', value: summary.totalExpense, color: '#fb7185' },
          { name: 'Remaining Cash', value: Math.max(0, summary.totalIncome - summary.totalExpense), color: '#34d399' }
        ].filter((d) => d.value > 0)
      : [];

  const filteredTx = transactions.filter((t) => {
    if (phaseFilter === 'lamaran') return t.event_phase === 'lamaran';
    if (phaseFilter === 'wedding') return t.event_phase === 'wedding';
    if (phaseFilter === 'income') return t.type === 'income';
    if (phaseFilter === 'expense') return t.type === 'expense';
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
      toast.success(txForm.type === 'income' ? 'Wedding deposit recorded!' : 'Wedding expense recorded!');
      if (txForm.type === 'income' && onCelebrate) onCelebrate();
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeleteTx = async (id) => {
    const ok = await confirm({
      title: 'Delete wedding transaction?',
      message: 'This entry will be removed from your separate wedding budget.',
      confirmText: 'Delete',
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/finance/${id}`);
      toast.success('Deleted');
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSeedSeserahan = async () => {
    setSeedingSeserahan(true);
    try {
      await apiPost('/api/wedding/seserahan/seed-defaults', {});
      toast.success('Loaded 6 starter seserahan items!');
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSeedingSeserahan(false);
    }
  };

  const handleAddSeserahan = async (e) => {
    e.preventDefault();
    if (!sesForm.item_name.trim()) return;
    try {
      await apiPost('/api/wedding/seserahan', {
        item_name: sesForm.item_name.trim(),
        category: sesForm.category || 'Seserahan',
        estimated_price: parseInt(sesForm.estimated_price || '0', 10) || 0,
        actual_price: parseInt(sesForm.actual_price || '0', 10) || 0
      });
      setShowSeserahanModal(false);
      setSesForm({ item_name: '', category: 'Seserahan', estimated_price: '', actual_price: '' });
      toast.success('Seserahan item added');
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCycleSeserahan = async (item) => {
    const order = ['planned', 'bought', 'wrapped'];
    const next = order[(order.indexOf(item.status) + 1) % order.length];
    try {
      await apiPut(`/api/wedding/seserahan/${item.id}`, { status: next });
      if (next === 'wrapped' && onCelebrate) onCelebrate();
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeleteSeserahan = async (id) => {
    try {
      await apiDelete(`/api/wedding/seserahan/${id}`);
      toast.success('Item removed');
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner — Separate from Daily Finance */}
      <div className="app-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-white/[0.07]">
          <div>
            <span className="badge text-[10px] mb-1">100% Separate from Daily Finance</span>
            <h3 className="text-base font-bold text-white">Lamaran & Wedding Cashflow</h3>
            <p className="text-[11px] text-zinc-500">Dedicated ledger for deposits, lamaran, seserahan & vendors</p>
          </div>
          <button
            type="button"
            onClick={() => setShowTxModal(true)}
            className="btn-primary text-xs py-2 px-3.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Entry</span>
          </button>
        </div>

        {/* Proportional 3-Metric Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5 text-xs">
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">Income</span>
            <span className="text-sm font-bold text-emerald-400 tabular-nums whitespace-nowrap">
              {formatRp(summary.totalIncome)}
            </span>
          </div>
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">Expense</span>
            <span className="text-sm font-bold text-rose-400 tabular-nums whitespace-nowrap">
              {formatRp(summary.totalExpense)}
            </span>
          </div>
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">Cash Left</span>
            <span className="text-sm font-bold text-white tabular-nums whitespace-nowrap">
              {formatRp(summary.netBalance)}
            </span>
          </div>
        </div>

        {/* Separate Lamaran vs Akad/Resepsi Budget Bars */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="app-card-elevated p-3.5 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex justify-between items-center gap-2 text-xs">
              <span className="font-semibold text-zinc-200 truncate">Lamaran Budget</span>
              <span className="font-bold shrink-0" style={{ color: 'var(--color-accent)' }}>
                {lamaranBudget > 0 ? `${lamaranPct}% used` : formatRp(summary.lamaranSpent)}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${lamaranPct}%`, background: 'var(--color-accent)' }}
              />
            </div>
            <p className="text-[11px] text-zinc-500 truncate">
              Spent {formatRp(summary.lamaranSpent)} {lamaranBudget > 0 ? `of ${formatRp(lamaranBudget)}` : '(set in Plan Settings)'}
            </p>
          </div>

          <div className="app-card-elevated p-3.5 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex justify-between items-center gap-2 text-xs">
              <span className="font-semibold text-zinc-200 truncate">Wedding (Akad & Resepsi)</span>
              <span className="font-bold text-purple-300 shrink-0">
                {weddingBudget > 0 ? `${weddingPct}% used` : formatRp(summary.weddingSpent)}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden">
              <div
                className="h-full rounded-full bg-purple-400 transition-all duration-300"
                style={{ width: `${weddingPct}%` }}
              />
            </div>
            <p className="text-[11px] text-zinc-500 truncate">
              Spent {formatRp(summary.weddingSpent)} {weddingBudget > 0 ? `of ${formatRp(weddingBudget)}` : '(set in Plan Settings)'}
            </p>
          </div>
        </div>
      </div>

      {/* Visual Percentage Diagrams Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        {/* Diagram 1: Income vs Expense % Donut */}
        <div className="app-card p-5 flex flex-col justify-between gap-3 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">Income vs Expense %</h4>
              <p className="text-[11px] text-zinc-500">Ratio of wedding spending to deposits</p>
            </div>
            <span className="badge text-[10px] shrink-0">
              {summary.savedPctOfIncome}% Saved
            </span>
          </div>

          {cashflowPieData.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-10">Add wedding income or expenses to see your diagram.</p>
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
                      Spent
                    </span>
                    <span className="font-bold text-rose-400">{summary.expensePctOfIncome}%</span>
                  </div>
                  <p className="text-[11px] text-zinc-500 pl-4 truncate">{formatRp(summary.totalExpense)}</p>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-300 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
                      Remaining
                    </span>
                    <span className="font-bold text-emerald-400">{summary.savedPctOfIncome}%</span>
                  </div>
                  <p className="text-[11px] text-zinc-500 pl-4 truncate">{formatRp(Math.max(0, summary.netBalance))}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Diagram 2: Expense Category % Breakdown */}
        <div className="app-card p-5 flex flex-col justify-between gap-3 min-w-0">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">Expense Breakdown %</h4>
            <p className="text-[11px] text-zinc-500">Where your lamaran & wedding funds go</p>
          </div>

          {summary.expenseByCategory.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-10">No wedding expenses recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {summary.expenseByCategory.slice(0, 5).map((cat, idx) => (
                <div key={cat.name} className="space-y-1 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-200 font-medium truncate">{cat.name}</span>
                    <span className="text-zinc-400 shrink-0">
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
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">Couple Contribution Share</h4>
              <p className="text-[11px] text-zinc-500">Percentage of wedding deposits contributed together</p>
            </div>
            <span className="text-xs font-bold text-white shrink-0">{formatRp(summary.totalIncome)}</span>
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
                <span className="font-bold text-white shrink-0 ml-2">{c.percentage}%</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Seserahan / Hantaran Tracker */}
      <div className="app-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">Seserahan & Hantaran Tracker</h4>
            <p className="text-[11px] text-zinc-500">Track Lamaran hantaran items, estimated cost & wrapped status</p>
          </div>
          <button
            type="button"
            onClick={() => setShowSeserahanModal(true)}
            className="btn-secondary text-xs py-1.5 px-3"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Item
          </button>
        </div>

        {seserahanItems.length === 0 ? (
          <div className="text-center py-6 space-y-3">
            <p className="text-xs text-zinc-400">Start with 6 classic Indonesian Lamaran seserahan items or add your own.</p>
            <button
              type="button"
              onClick={handleSeedSeserahan}
              disabled={seedingSeserahan}
              className="btn-primary text-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {seedingSeserahan ? 'Loading...' : 'Load 6 Starter Seserahan Items'}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {seserahanItems.map((item) => {
              const st = SESERAHAN_STATUS[item.status] || SESERAHAN_STATUS.planned;
              return (
                <div key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-100 truncate">{item.item_name}</p>
                    <p className="text-[11px] text-zinc-500">
                      {item.category} · Est. {formatRp(item.estimated_price)}
                      {item.actual_price > 0 ? ` · Paid ${formatRp(item.actual_price)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCycleSeserahan(item)}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition-all active:scale-95 ${st.cls}`}
                      title="Tap to change status"
                    >
                      {st.label}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSeserahan(item.id)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                      aria-label="Delete item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Wedding Transactions Ledger */}
      <div className="app-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">Wedding Ledger</h4>
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
            {['all', 'lamaran', 'wedding', 'income', 'expense'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setPhaseFilter(f)}
                className={`chip capitalize text-[11px] ${phaseFilter === f ? 'chip-active' : ''}`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {filteredTx.length === 0 ? (
          <p className="text-center py-6 text-xs text-zinc-500">No wedding transactions yet.</p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {filteredTx.map((t) => (
              <div key={t.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-white truncate">{t.category}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.07] text-zinc-300 capitalize">
                      {t.event_phase}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 truncate">
                    {t.note || t.type} · {t.date} · {t.display_name || t.username}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`font-bold ${t.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {t.type === 'income' ? '+' : '-'} {formatRp(t.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteTx(t.id)}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                    aria-label="Delete wedding entry"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Wedding Income / Expense Modal */}
      {showTxModal && (
        <div className="modal-overlay" onClick={() => setShowTxModal(false)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">Add Wedding Cashflow</h3>
              <button type="button" onClick={() => setShowTxModal(false)} className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-zinc-400 hover:text-white">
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
                    className={`py-2 rounded-lg text-xs font-semibold capitalize transition-all ${
                      txForm.type === tp ? 'text-[#0b0a0e]' : 'text-zinc-400 hover:text-white'
                    }`}
                    style={txForm.type === tp ? { background: 'var(--color-accent)' } : undefined}
                  >
                    {tp === 'income' ? 'Income / Setoran' : 'Expense / Keluar'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Event Phase</label>
                  <select
                    value={txForm.event_phase}
                    onChange={(e) => setTxForm({ ...txForm, event_phase: e.target.value })}
                    className="input-field text-xs"
                  >
                    <option value="lamaran">Lamaran (Engagement)</option>
                    <option value="wedding">Wedding (Akad & Resepsi)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Category</label>
                  <select
                    value={txForm.category}
                    onChange={(e) => setTxForm({ ...txForm, category: e.target.value })}
                    className="input-field text-xs"
                  >
                    {(txForm.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Amount (IDR)</label>
                  <input
                    type="number"
                    value={txForm.amount}
                    onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })}
                    placeholder="e.g. 2500000"
                    className="input-field text-sm font-semibold"
                    min="1"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Date</label>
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
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">Note (optional)</label>
                <input
                  type="text"
                  value={txForm.note}
                  onChange={(e) => setTxForm({ ...txForm, note: e.target.value })}
                  placeholder="e.g. DP Dekor Lamaran, Setoran Desember"
                  className="input-field text-xs"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button type="button" onClick={() => setShowTxModal(false)} className="btn-secondary flex-1 text-xs">Cancel</button>
                <button type="submit" className="btn-primary flex-1 text-xs">
                  <Check className="w-3.5 h-3.5" />
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Seserahan Item Modal */}
      {showSeserahanModal && (
        <div className="modal-overlay" onClick={() => setShowSeserahanModal(false)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">Add Seserahan / Hantaran</h3>
              <button type="button" onClick={() => setShowSeserahanModal(false)} className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddSeserahan} className="space-y-3">
              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">Item Name</label>
                <input
                  type="text"
                  value={sesForm.item_name}
                  onChange={(e) => setSesForm({ ...sesForm, item_name: e.target.value })}
                  placeholder="e.g. Cincin Lamaran, Skincare Set"
                  className="input-field text-sm"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Estimated Price (IDR)</label>
                  <input
                    type="number"
                    value={sesForm.estimated_price}
                    onChange={(e) => setSesForm({ ...sesForm, estimated_price: e.target.value })}
                    placeholder="0"
                    className="input-field text-xs"
                    min="0"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Actual Paid (IDR)</label>
                  <input
                    type="number"
                    value={sesForm.actual_price}
                    onChange={(e) => setSesForm({ ...sesForm, actual_price: e.target.value })}
                    placeholder="0"
                    className="input-field text-xs"
                    min="0"
                  />
                </div>
              </div>
              <div className="flex gap-2.5 pt-2">
                <button type="button" onClick={() => setShowSeserahanModal(false)} className="btn-secondary flex-1 text-xs">Cancel</button>
                <button type="submit" className="btn-primary flex-1 text-xs">Save Item</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
