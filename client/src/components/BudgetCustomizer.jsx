import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus, Pencil, Trash2, X, Check, SlidersHorizontal,
  Sparkles, ChevronDown, ChevronUp, AlertTriangle, RefreshCw
} from 'lucide-react';
import { apiPost, apiPut, apiDelete } from '../hooks/useApi';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';

const formatRp = (n) => `Rp ${Math.round(Number(n || 0)).toLocaleString('id-ID')}`;

const BUDGET_CATEGORIES = [
  'Lamaran',
  'Seserahan & Mahar',
  'Cincin',
  'Venue / Gedung',
  'Catering',
  'Dekorasi',
  'MUA & Busana',
  'Foto & Video',
  'Undangan & Souvenir',
  'Admin / KUA',
  'Entertainment',
  'Other'
];

function getBudgetCategoryLabel(cat, tr) {
  const map = {
    'Lamaran': tr('Engagement', 'Lamaran'),
    'Seserahan & Mahar': tr('Gifts & Dowry', 'Seserahan & Mahar'),
    'Cincin': tr('Rings', 'Cincin'),
    'Venue / Gedung': tr('Venue / Hall', 'Lokasi / Gedung'),
    'Catering': tr('Catering', 'Katering'),
    'Dekorasi': tr('Decoration', 'Dekorasi'),
    'MUA & Busana': tr('Makeup & Attire', 'MUA & Busana'),
    'Foto & Video': tr('Photo & Video', 'Foto & Video'),
    'Undangan & Souvenir': tr('Invitations & Favors', 'Undangan & Souvenir'),
    'Admin / KUA': tr('Legal / Ceremony Admin', 'Admin / KUA'),
    'Entertainment': tr('Entertainment', 'Hiburan'),
    'Other': tr('Other', 'Lainnya')
  };
  return map[cat] || cat;
}

export default function BudgetCustomizer({
  budgetData,
  savings,
  lamaranSpent = 0,
  weddingSpent = 0,
  onRefresh
}) {
  const { toast, confirm } = useUi();
  const { t, tr } = useLanguage();

  const items = budgetData?.items || [];
  const totals = budgetData?.totals || { lamaran: 0, wedding: 0, combined: 0 };
  const modes = budgetData?.modes || {
    lamaran: savings?.lamaranBudgetMode || 'manual',
    wedding: savings?.weddingBudgetMode || 'manual'
  };

  const lamaranBudget = Number(savings?.lamaranBudget || 0);
  const weddingBudget = Number(savings?.weddingBudget || 0);
  const lamaranPct = lamaranBudget > 0 ? Math.min(100, Math.round((lamaranSpent / lamaranBudget) * 100)) : 0;
  const weddingPct = weddingBudget > 0 ? Math.min(100, Math.round((weddingSpent / weddingBudget) * 100)) : 0;

  const [showBreakdown, setShowBreakdown] = useState(() => items.length > 0);
  const [activePhase, setActivePhase] = useState('lamaran'); // 'lamaran' | 'wedding'
  const [editingPhaseBudget, setEditingPhaseBudget] = useState(null); // 'lamaran' | 'wedding' | null
  const [budgetInput, setBudgetInput] = useState('');
  const [savingBudget, setSavingBudget] = useState(false);

  const [itemModal, setItemModal] = useState(null); // null | { mode: 'add' | 'edit', item?: object }
  const [itemForm, setItemForm] = useState({
    event_phase: 'lamaran',
    category: 'Lamaran',
    item_name: '',
    planned_amount: '',
    notes: ''
  });
  const [savingItem, setSavingItem] = useState(false);
  const [seedingPhase, setSeedingPhase] = useState(false);

  const phaseItems = items.filter((i) => i.event_phase === activePhase);
  const phaseBreakdownTotal = activePhase === 'lamaran' ? totals.lamaran : totals.wedding;
  const phaseCurrentBudget = activePhase === 'lamaran' ? lamaranBudget : weddingBudget;
  const phaseMode = activePhase === 'lamaran' ? modes.lamaran : modes.wedding;

  const startEditBudget = (phase) => {
    setEditingPhaseBudget(phase);
    setBudgetInput(String(phase === 'lamaran' ? lamaranBudget : weddingBudget));
  };

  const savePhaseBudget = async (e) => {
    e.preventDefault();
    const val = Math.max(0, parseInt(budgetInput || '0', 10) || 0);
    setSavingBudget(true);
    try {
      const payload =
        editingPhaseBudget === 'lamaran'
          ? { lamaran_budget: val, lamaran_budget_mode: 'manual' }
          : { target_budget: val, wedding_budget_mode: 'manual' };
      await apiPut('/api/wedding/settings', payload);
      setEditingPhaseBudget(null);
      toast.success(tr('Budget saved', 'Anggaran disimpan'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingBudget(false);
    }
  };

  const handleToggleMode = async (phase) => {
    const current = phase === 'lamaran' ? modes.lamaran : modes.wedding;
    const next = current === 'breakdown' ? 'manual' : 'breakdown';
    try {
      const payload =
        phase === 'lamaran'
          ? { lamaran_budget_mode: next }
          : { wedding_budget_mode: next };
      await apiPut('/api/wedding/settings', payload);
      toast.success(next === 'breakdown' ? t('budget.syncedAuto') : t('budget.manualMode'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openAddModal = (phase = activePhase) => {
    setItemForm({
      event_phase: phase,
      category: phase === 'lamaran' ? 'Lamaran' : 'Venue / Gedung',
      item_name: '',
      planned_amount: '',
      notes: ''
    });
    setItemModal({ mode: 'add' });
  };

  const openEditModal = (item) => {
    setItemForm({
      event_phase: item.event_phase || 'wedding',
      category: item.category || 'Other',
      item_name: item.item_name || '',
      planned_amount: String(item.planned_amount || 0),
      notes: item.notes || ''
    });
    setItemModal({ mode: 'edit', item });
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    if (!itemForm.item_name.trim()) return;
    setSavingItem(true);
    try {
      const payload = {
        event_phase: itemForm.event_phase,
        category: itemForm.category || 'Other',
        item_name: itemForm.item_name.trim(),
        planned_amount: Math.max(0, parseInt(itemForm.planned_amount || '0', 10) || 0),
        notes: itemForm.notes.trim()
      };
      if (itemModal?.mode === 'edit' && itemModal.item?.id) {
        await apiPut(`/api/wedding/budget-items/${itemModal.item.id}`, payload);
      } else {
        await apiPost('/api/wedding/budget-items', payload);
      }
      setItemModal(null);
      setShowBreakdown(true);
      toast.success(tr('Budget item saved', 'Item anggaran disimpan'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteItem = async (item) => {
    const ok = await confirm({
      title: `${t('common.delete')} "${item.item_name}"?`,
      message: formatRp(item.planned_amount),
      confirmText: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/budget-items/${item.id}`);
      toast.success(tr('Budget item deleted', 'Item anggaran dihapus'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSeedTemplate = async (phase) => {
    setSeedingPhase(true);
    try {
      await apiPost('/api/wedding/budget-items/seed-defaults', { event_phase: phase });
      toast.success(tr('Starter breakdown loaded!', 'Templat rincian berhasil dimuat!'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSeedingPhase(false);
    }
  };

  const renderPhaseCard = (phase, title, budget, spent, pct, mode, accentClass, barStyle) => {
    const isEditing = editingPhaseBudget === phase;
    const isOver = budget > 0 && spent > budget;
    return (
      <div className="app-card-elevated p-3.5 flex flex-col justify-between gap-2 min-w-0 overflow-hidden">
        <div className="flex items-start justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className="font-semibold text-zinc-100 block truncate">{title}</span>
            <span className="text-[10px] text-zinc-500">
              {mode === 'breakdown' ? t('budget.autoSync') : t('budget.manualMode')}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`font-bold tabular-nums ${isOver ? 'text-rose-400' : accentClass}`}
              style={!isOver && !accentClass ? { color: 'var(--color-accent)' } : undefined}
            >
              {budget > 0 ? `${pct}%` : formatRp(spent)}
            </span>
            <button
              type="button"
              onClick={() => startEditBudget(phase)}
              className="p-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white transition-colors"
              title={t('budget.editBudget')}
              aria-label={t('budget.editBudget')}
            >
              <Pencil className="w-3 h-3" />
            </button>
          </div>
        </div>

        {isEditing ? (
          <form onSubmit={savePhaseBudget} className="flex items-center gap-1.5 pt-1">
            <input
              type="number"
              min="0"
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
              className="input-field text-xs py-1.5 px-2.5 flex-1 min-w-0 tabular-nums"
              placeholder="0"
              autoFocus
            />
            <button
              type="submit"
              disabled={savingBudget}
              className="btn-primary py-1.5 px-2.5 text-[11px] shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setEditingPhaseBudget(null)}
              className="btn-secondary py-1.5 px-2 text-[11px] shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        ) : (
          <>
            <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${isOver ? 'bg-rose-400' : ''}`}
                style={{ width: `${pct}%`, ...(isOver ? {} : barStyle) }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-zinc-400">
              <span className="tabular-nums truncate">
                {t('common.spent')}: <strong className="text-zinc-200">{formatRp(spent)}</strong>
              </span>
              <span className="tabular-nums truncate">
                {t('wedding.target')}: <strong className="text-zinc-200">{budget > 0 ? formatRp(budget) : '—'}</strong>
              </span>
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Dual Phase Budget Cards with Inline Edit */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {renderPhaseCard(
          'lamaran',
          t('budget.lamaranBudget'),
          lamaranBudget,
          lamaranSpent,
          lamaranPct,
          modes.lamaran,
          '',
          { background: 'var(--color-accent)' }
        )}
        {renderPhaseCard(
          'wedding',
          t('budget.weddingBudget'),
          weddingBudget,
          weddingSpent,
          weddingPct,
          modes.wedding,
          'text-purple-300',
          { background: '#c084fc' }
        )}
      </div>

      {/* Expandable Per-Item Budget Breakdown Card */}
      <div className="app-card-elevated p-4 space-y-3 border border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 shrink-0" style={{ color: 'var(--color-accent)' }} />
            <div className="min-w-0">
              <h4 className="text-xs font-bold text-zinc-100 truncate">{t('budget.breakdown')}</h4>
              <p className="text-[11px] text-zinc-500 truncate">{t('budget.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowBreakdown((v) => !v)}
            className="btn-secondary text-[11px] py-1.5 px-3 shrink-0"
          >
            {showBreakdown ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>{t('budget.hideBreakdown')}</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>{t('budget.showBreakdown')} ({items.length})</span>
              </>
            )}
          </button>
        </div>

        {showBreakdown && (
          <div className="space-y-3 pt-2 border-t border-white/[0.07] animate-fade-in">
            {/* Phase Tabs + Add Item */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex p-1 rounded-xl bg-black/35 border border-white/[0.08] gap-1">
                {(['lamaran', 'wedding']).map((ph) => {
                  const active = activePhase === ph;
                  const count = items.filter((i) => i.event_phase === ph).length;
                  return (
                    <button
                      key={ph}
                      type="button"
                      onClick={() => setActivePhase(ph)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        active ? 'text-[#0b0a0e]' : 'text-zinc-400 hover:text-white'
                      }`}
                      style={active ? { background: 'var(--color-accent)' } : undefined}
                    >
                      {ph === 'lamaran' ? t('seserahan.phaseLamaran') : t('seserahan.phaseWedding')} ({count})
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => openAddModal(activePhase)}
                className="btn-primary text-xs py-1.5 px-3"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('budget.addItem')}</span>
              </button>
            </div>

            {/* Auto-Sum Toggle Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07] text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${phaseMode === 'breakdown' ? 'text-emerald-400' : 'text-zinc-500'}`} />
                <span className="text-zinc-300 font-medium truncate">
                  {t('budget.autoSync')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleToggleMode(activePhase)}
                className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                  phaseMode === 'breakdown' ? 'bg-emerald-500' : 'bg-zinc-700'
                }`}
                role="switch"
                aria-checked={phaseMode === 'breakdown'}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    phaseMode === 'breakdown' ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Breakdown Items List */}
            {phaseItems.length === 0 ? (
              <div className="text-center py-5 space-y-3">
                <p className="text-xs text-zinc-400">
                  {t('budget.emptyPhase', {
                    phase: activePhase === 'lamaran' ? t('seserahan.phaseLamaran') : t('seserahan.phaseWedding')
                  })}
                </p>
                <button
                  type="button"
                  onClick={() => handleSeedTemplate(activePhase)}
                  disabled={seedingPhase}
                  className="btn-secondary text-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{seedingPhase ? t('common.loading') : t('budget.loadTemplate')}</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {phaseItems.map((item) => {
                  const spent = Number(item.category_spent || 0);
                  const planned = Number(item.planned_amount || 0);
                  const pct = planned > 0 ? Math.min(100, Math.round((spent / planned) * 100)) : 0;
                  return (
                    <div key={item.id} className="py-2.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-zinc-100 break-words">{item.item_name}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-400">
                              {getBudgetCategoryLabel(item.category, tr)}
                            </span>
                          </div>
                          {item.notes && (
                            <p className="text-[11px] text-zinc-500 mt-0.5 break-words">{item.notes}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-bold text-white tabular-nums whitespace-nowrap">
                            {formatRp(planned)}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-white/10"
                            aria-label={t('common.edit')}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteItem(item)}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                            aria-label={t('common.delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {spent > 0 && (
                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] text-zinc-500 tabular-nums">
                            <span>{t('common.spent')} ({getBudgetCategoryLabel(item.category, tr)}): {formatRp(spent)}</span>
                            <span className={spent > planned ? 'text-rose-400 font-semibold' : 'text-zinc-400'}>
                              {pct}%
                            </span>
                          </div>
                          <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${spent > planned ? 'bg-rose-400' : 'bg-emerald-400'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Breakdown Footer Summary */}
            <div className="pt-2.5 border-t border-white/[0.07] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-zinc-400 font-medium">{t('budget.breakdownTotal')}</span>
                <span className="font-bold text-sm text-white tabular-nums whitespace-nowrap">
                  {formatRp(phaseBreakdownTotal)}
                </span>
              </div>

              {phaseMode === 'breakdown' ? (
                <p className="text-[11px] text-emerald-400 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('budget.syncedAuto')}</span>
                </p>
              ) : phaseCurrentBudget > 0 && phaseBreakdownTotal > phaseCurrentBudget ? (
                <p className="text-[11px] text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {t('budget.overWarning', { diff: formatRp(phaseBreakdownTotal - phaseCurrentBudget) })}
                  </span>
                </p>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Breakdown Item Modal (Portaled above nav) */}
      {itemModal && createPortal(
        <div className="modal-overlay" onClick={() => setItemModal(null)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">
                {itemModal.mode === 'edit' ? t('budget.editItem') : t('budget.addItem')}
              </h3>
              <button
                type="button"
                onClick={() => setItemModal(null)}
                className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveItem} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Event Phase', 'Tahap Acara')}
                  </label>
                  <select
                    value={itemForm.event_phase}
                    onChange={(e) => setItemForm({ ...itemForm, event_phase: e.target.value })}
                    className="input-field text-xs"
                  >
                    <option value="lamaran">{t('seserahan.phaseLamaran')}</option>
                    <option value="wedding">{t('seserahan.phaseWedding')}</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">{t('budget.category')}</label>
                  <select
                    value={itemForm.category}
                    onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}
                    className="input-field text-xs"
                  >
                    {BUDGET_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{getBudgetCategoryLabel(c, tr)}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">{t('budget.itemName')}</label>
                <input
                  type="text"
                  value={itemForm.item_name}
                  onChange={(e) => setItemForm({ ...itemForm, item_name: e.target.value })}
                  placeholder={tr('e.g. Catering 300 guests, Engagement backdrop', 'cth. Katering 300 orang, Backdrop Lamaran')}
                  className="input-field text-sm"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">{t('budget.plannedAmount')}</label>
                <input
                  type="number"
                  min="0"
                  value={itemForm.planned_amount}
                  onChange={(e) => setItemForm({ ...itemForm, planned_amount: e.target.value })}
                  placeholder={tr('e.g. 5000000', 'cth. 5000000')}
                  className="input-field text-sm font-semibold tabular-nums"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {t('common.notes')} ({t('common.optional')})
                </label>
                <input
                  type="text"
                  value={itemForm.notes}
                  onChange={(e) => setItemForm({ ...itemForm, notes: e.target.value })}
                  placeholder={tr('e.g. 30% deposit, includes free buffet', 'cth. DP 30%, gratis prasmanan tambahan')}
                  className="input-field text-xs"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button type="button" onClick={() => setItemModal(null)} className="btn-secondary flex-1 text-xs">
                  {t('common.cancel')}
                </button>
                <button type="submit" disabled={savingItem} className="btn-primary flex-1 text-xs disabled:opacity-50">
                  <Check className="w-3.5 h-3.5" />
                  <span>{savingItem ? t('common.saving') : t('common.save')}</span>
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
