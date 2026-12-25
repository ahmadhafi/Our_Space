import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus, FolderPlus, Pencil, Trash2, X, Check, ExternalLink,
  Sparkles, Gift, ShoppingBag, MessageSquare
} from 'lucide-react';
import { apiPost, apiPut, apiDelete } from '../hooks/useApi';
import { useUi } from './UiProvider';
import { useT } from '../i18n';

const formatRp = (n) => `Rp ${Math.round(Number(n || 0)).toLocaleString('id-ID')}`;

function detectStoreLabel(url, fallbackLabel) {
  if (!url) return fallbackLabel;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes('shopee')) return 'Shopee';
    if (host.includes('tokopedia')) return 'Tokopedia';
    if (host.includes('lazada')) return 'Lazada';
    if (host.includes('blibli')) return 'Blibli';
    if (host.includes('tiktok')) return 'TikTok Shop';
    if (host.includes('zalora')) return 'Zalora';
    if (host.includes('sociolla')) return 'Sociolla';
    if (host.includes('instagram')) return 'Instagram';
    return host.replace(/^www\./, '').split('.')[0] || fallbackLabel;
  } catch {
    return fallbackLabel;
  }
}

export default function SeserahanPlanner({ seserahanData, onRefresh, onCelebrate }) {
  const { toast, confirm } = useUi();
  const t = useT();

  const allItems = seserahanData?.items || [];
  const savedSections = seserahanData?.sections || [];
  const summary = seserahanData?.summary || {
    overall: { totalItems: 0, checkedItems: 0, totalPlanned: 0, totalActual: 0, remainingNeeded: 0, progressPct: 0 },
    lamaran: { totalItems: 0, checkedItems: 0, totalPlanned: 0, totalActual: 0, remainingNeeded: 0, progressPct: 0 },
    wedding: { totalItems: 0, checkedItems: 0, totalPlanned: 0, totalActual: 0, remainingNeeded: 0, progressPct: 0 }
  };

  const [activePhase, setActivePhase] = useState('lamaran'); // 'lamaran' | 'wedding'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unchecked' | 'done'
  const [seeding, setSeeding] = useState(false);

  // Add Section Modal
  const [showSectionModal, setShowSectionModal] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [savingSection, setSavingSection] = useState(false);

  // Add / Edit Item Modal
  const [itemModal, setItemModal] = useState(null); // null | { mode: 'add' | 'edit', item?: object }
  const [itemForm, setItemForm] = useState({
    event_phase: 'lamaran',
    section: '',
    customSection: '',
    item_name: '',
    quantity: '1',
    estimated_price: '',
    actual_price: '',
    status: 'planned',
    link: '',
    notes: ''
  });
  const [savingItem, setSavingItem] = useState(false);

  const STATUS_META = {
    planned: { label: t('seserahan.statusPlanned'), cls: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30' },
    bought: { label: t('seserahan.statusBought'), cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
    wrapped: { label: t('seserahan.statusWrapped'), cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' }
  };

  const phaseItems = useMemo(
    () => allItems.filter((i) => (i.event_phase || 'lamaran') === activePhase),
    [allItems, activePhase]
  );

  const phaseSections = useMemo(() => {
    const map = new Map();
    for (const s of savedSections) {
      if ((s.event_phase || 'lamaran') === activePhase) {
        map.set(s.name, { id: s.id, name: s.name, items: [] });
      }
    }
    for (const item of phaseItems) {
      const secName = item.section || item.category || 'Seserahan';
      if (!map.has(secName)) {
        map.set(secName, { id: null, name: secName, items: [] });
      }
      map.get(secName).items.push(item);
    }
    return Array.from(map.values());
  }, [savedSections, phaseItems, activePhase]);

  const phaseStats = activePhase === 'wedding' ? summary.wedding : summary.lamaran;
  const phaseLabel = activePhase === 'wedding' ? t('seserahan.phaseWedding') : t('seserahan.phaseLamaran');

  const sectionNamesForForm = useMemo(() => {
    const names = new Set();
    for (const s of savedSections) {
      if ((s.event_phase || 'lamaran') === itemForm.event_phase) names.add(s.name);
    }
    for (const i of allItems) {
      if ((i.event_phase || 'lamaran') === itemForm.event_phase) {
        names.add(i.section || i.category || 'Seserahan');
      }
    }
    if (names.size === 0) {
      ['Ibadah', 'Skincare & Makeup', 'Fashion', 'Perhiasan', 'Mahar', 'Konsumsi & Hantaran'].forEach((n) => names.add(n));
    }
    return Array.from(names);
  }, [savedSections, allItems, itemForm.event_phase]);

  const handleAddSection = async (e) => {
    e.preventDefault();
    if (!newSectionName.trim()) return;
    setSavingSection(true);
    try {
      await apiPost('/api/wedding/seserahan/sections', {
        event_phase: activePhase,
        name: newSectionName.trim()
      });
      setNewSectionName('');
      setShowSectionModal(false);
      toast.success(t('seserahan.addSection'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingSection(false);
    }
  };

  const handleDeleteEmptySection = async (sectionObj) => {
    if (!sectionObj?.id) return;
    try {
      await apiDelete(`/api/wedding/seserahan/sections/${sectionObj.id}`);
      toast.success(t('common.delete'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openAddItemModal = (defaultSection = '') => {
    const firstSec = defaultSection || phaseSections[0]?.name || 'Seserahan';
    setItemForm({
      event_phase: activePhase,
      section: firstSec,
      customSection: '',
      item_name: '',
      quantity: '1',
      estimated_price: '',
      actual_price: '',
      status: 'planned',
      link: '',
      notes: ''
    });
    setItemModal({ mode: 'add' });
  };

  const openEditItemModal = (item) => {
    setItemForm({
      event_phase: item.event_phase || 'lamaran',
      section: item.section || item.category || 'Seserahan',
      customSection: '',
      item_name: item.item_name || '',
      quantity: String(item.quantity || 1),
      estimated_price: String(item.estimated_price || 0),
      actual_price: String(item.actual_price || 0),
      status: item.status || 'planned',
      link: item.link || '',
      notes: item.notes || ''
    });
    setItemModal({ mode: 'edit', item });
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    if (!itemForm.item_name.trim()) return;
    const resolvedSection =
      itemForm.section === '__new__'
        ? itemForm.customSection.trim() || 'Seserahan'
        : itemForm.section.trim() || 'Seserahan';

    setSavingItem(true);
    try {
      const payload = {
        event_phase: itemForm.event_phase,
        section: resolvedSection,
        category: resolvedSection,
        item_name: itemForm.item_name.trim(),
        quantity: Math.max(1, parseInt(itemForm.quantity || '1', 10) || 1),
        estimated_price: Math.max(0, parseInt(itemForm.estimated_price || '0', 10) || 0),
        actual_price: Math.max(0, parseInt(itemForm.actual_price || '0', 10) || 0),
        status: itemForm.status,
        link: itemForm.link.trim(),
        notes: itemForm.notes.trim()
      };

      if (itemModal?.mode === 'edit' && itemModal.item?.id) {
        await apiPut(`/api/wedding/seserahan/${itemModal.item.id}`, payload);
      } else {
        await apiPost('/api/wedding/seserahan', payload);
      }

      setItemModal(null);
      toast.success(t('common.save'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingItem(false);
    }
  };

  const handleToggleCheck = async (item) => {
    const isChecked = item.status === 'bought' || item.status === 'wrapped';
    const nextStatus = isChecked ? 'planned' : 'bought';
    try {
      await apiPut(`/api/wedding/seserahan/${item.id}`, { status: nextStatus });
      if (!isChecked && onCelebrate) onCelebrate();
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCycleStatus = async (item) => {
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

  const handleDeleteItem = async (item) => {
    const ok = await confirm({
      title: `${t('common.delete')} "${item.item_name}"?`,
      message: formatRp(item.estimated_price),
      confirmText: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/seserahan/${item.id}`);
      toast.success(t('common.delete'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSeedDefaults = async () => {
    setSeeding(true);
    try {
      await apiPost('/api/wedding/seserahan/seed-defaults', { event_phase: activePhase });
      toast.success(t('seserahan.loadStarter', { phase: phaseLabel }));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSeeding(false);
    }
  };

  const filterItem = (item) => {
    const checked = item.status === 'bought' || item.status === 'wrapped';
    if (statusFilter === 'unchecked') return !checked;
    if (statusFilter === 'done') return checked;
    return true;
  };

  return (
    <div className="space-y-4">
      {/* Header & Combined Lamaran + Wedding Budget Totals */}
      <div className="app-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2.5 pb-3 border-b border-white/[0.07]">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Gift className="w-4 h-4 shrink-0" style={{ color: 'var(--color-accent)' }} />
              <span>{t('seserahan.title')}</span>
            </h3>
            <p className="text-[11px] text-zinc-500 mt-0.5">{t('seserahan.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSectionModal(true)}
              className="btn-secondary text-xs py-2 px-3"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>{t('seserahan.addSection')}</span>
            </button>
            <button
              type="button"
              onClick={() => openAddItemModal()}
              className="btn-primary text-xs py-2 px-3.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('seserahan.addItem')}</span>
            </button>
          </div>
        </div>

        {/* Combined Overall Banner (Lamaran + Wedding) */}
        <div className="rounded-2xl p-3.5 bg-white/[0.03] border border-white/[0.07] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
              {t('seserahan.combinedOverview')}
            </span>
            <span className="text-sm font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--color-accent)' }}>
              {formatRp(summary.overall.totalPlanned)}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-zinc-400">
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-black/25 min-w-0">
              <span className="truncate">{t('seserahan.phaseLamaran')} ({summary.lamaran.checkedItems}/{summary.lamaran.totalItems})</span>
              <span className="font-semibold text-zinc-200 tabular-nums whitespace-nowrap shrink-0">
                {formatRp(summary.lamaran.totalPlanned)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-black/25 min-w-0">
              <span className="truncate">{t('seserahan.phaseWedding')} ({summary.wedding.checkedItems}/{summary.wedding.totalItems})</span>
              <span className="font-semibold text-zinc-200 tabular-nums whitespace-nowrap shrink-0">
                {formatRp(summary.wedding.totalPlanned)}
              </span>
            </div>
          </div>
        </div>

        {/* Phase Switcher: Separate Lamaran & Wedding Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black/35 border border-white/[0.08]">
          {(['lamaran', 'wedding']).map((ph) => {
            const active = activePhase === ph;
            const st = ph === 'wedding' ? summary.wedding : summary.lamaran;
            return (
              <button
                key={ph}
                type="button"
                onClick={() => setActivePhase(ph)}
                className={`py-2.5 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
                  active ? 'text-[#0b0a0e] shadow-sm' : 'text-zinc-400 hover:text-white'
                }`}
                style={active ? { background: 'var(--color-accent)' } : undefined}
              >
                <span>{ph === 'lamaran' ? t('seserahan.phaseLamaran') : t('seserahan.phaseWedding')}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full tabular-nums ${
                    active ? 'bg-black/20 text-[#0b0a0e]' : 'bg-white/10 text-zinc-300'
                  }`}
                >
                  {st.checkedItems}/{st.totalItems}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Phase 3-Metric Budget Cards (Zero Rupiah Overflow) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5 text-xs">
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">
              {t('seserahan.totalNeeded')}
            </span>
            <span className="text-sm font-bold text-white tabular-nums whitespace-nowrap">
              {formatRp(phaseStats.totalPlanned)}
            </span>
          </div>
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">
              {t('seserahan.totalSpent')}
            </span>
            <span className="text-sm font-bold text-emerald-400 tabular-nums whitespace-nowrap">
              {formatRp(phaseStats.totalActual)}
            </span>
          </div>
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">
              {t('seserahan.stillNeeded')}
            </span>
            <span className="text-sm font-bold text-amber-300 tabular-nums whitespace-nowrap">
              {formatRp(phaseStats.remainingNeeded)}
            </span>
          </div>
        </div>

        {/* Tracker Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-400">
              {t('seserahan.checkedProgress')} ({phaseLabel})
            </span>
            <span className="font-semibold text-zinc-100 tabular-nums">
              {t('seserahan.doneCount', { done: phaseStats.checkedItems, total: phaseStats.totalItems })} · {phaseStats.progressPct}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${phaseStats.progressPct}%`, background: 'var(--color-accent)' }}
            />
          </div>
        </div>

        {/* Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pt-1">
          {[
            { id: 'all', label: t('seserahan.filterAll') },
            { id: 'unchecked', label: t('seserahan.filterUnchecked') },
            { id: 'done', label: t('seserahan.filterDone') }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`chip text-[11px] ${statusFilter === f.id ? 'chip-active' : ''}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sections & Items List */}
      {phaseSections.length === 0 ? (
        <div className="app-card p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] flex items-center justify-center mx-auto">
            <ShoppingBag className="w-6 h-6" style={{ color: 'var(--color-accent)' }} />
          </div>
          <h4 className="font-bold text-sm text-zinc-100">
            {t('seserahan.emptyPhase', { phase: phaseLabel })}
          </h4>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleSeedDefaults}
              disabled={seeding}
              className="btn-primary text-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{seeding ? t('common.loading') : t('seserahan.loadStarter', { phase: phaseLabel })}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSectionModal(true)}
              className="btn-secondary text-xs"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>{t('seserahan.addSection')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {phaseSections.map((sec) => {
            const visibleItems = sec.items.filter(filterItem);
            const secDone = sec.items.filter((i) => i.status === 'bought' || i.status === 'wrapped').length;
            const secPlanned = sec.items.reduce((s, i) => s + Number(i.estimated_price || 0), 0);
            const secActual = sec.items.reduce((s, i) => s + Number(i.actual_price || 0), 0);

            if (statusFilter !== 'all' && visibleItems.length === 0) return null;

            return (
              <div key={sec.name} className="app-card p-4 space-y-2.5">
                {/* Section Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-bold text-sm text-white truncate">{sec.name}</h4>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.07] text-zinc-300 tabular-nums">
                        {secDone}/{sec.items.length}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
                      {t('seserahan.sectionSubtotal')}: <strong className="text-zinc-300">{formatRp(secPlanned)}</strong>
                      {secActual > 0 ? ` · ${t('seserahan.totalSpent')}: ${formatRp(secActual)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openAddItemModal(sec.name)}
                      className="btn-secondary text-[11px] py-1.5 px-2.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t('common.add')}</span>
                    </button>
                    {sec.items.length === 0 && sec.id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteEmptySection(sec)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                        title={t('common.delete')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Section Items */}
                {visibleItems.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-3 text-center">{t('seserahan.emptySection')}</p>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {visibleItems.map((item) => {
                      const checked = item.status === 'bought' || item.status === 'wrapped';
                      const stMeta = STATUS_META[item.status] || STATUS_META.planned;
                      const storeLabel = detectStoreLabel(item.link, t('seserahan.openLink'));
                      return (
                        <div key={item.id} className="py-3 flex items-start gap-3">
                          {/* Checkbox Tracker */}
                          <button
                            type="button"
                            onClick={() => handleToggleCheck(item)}
                            className="mt-0.5 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-all border active:scale-90"
                            style={
                              checked
                                ? { background: 'var(--color-accent)', borderColor: 'var(--color-accent)', color: '#09090b' }
                                : { borderColor: 'rgba(255,255,255,0.22)', background: 'transparent' }
                            }
                            aria-label="Toggle seserahan tracker"
                          >
                            {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </button>

                          {/* Item Details */}
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className={`text-sm font-semibold break-words ${checked ? 'line-through text-zinc-500' : 'text-zinc-100'}`}>
                                  {item.item_name}
                                  {item.quantity > 1 && (
                                    <span className="ml-1.5 text-[11px] font-medium px-1.5 py-0.5 rounded bg-white/[0.07] text-zinc-300 no-underline inline-block">
                                      ×{item.quantity}
                                    </span>
                                  )}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditItemModal(item)}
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

                            {/* Remark */}
                            {item.notes && (
                              <p className="text-[11px] text-zinc-400 flex items-start gap-1.5 break-words">
                                <MessageSquare className="w-3 h-3 mt-0.5 shrink-0 text-zinc-500" />
                                <span>{item.notes}</span>
                              </p>
                            )}

                            {/* Price + Status Pill + Direct E-Commerce Link */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-400 tabular-nums">
                                <span>
                                  {t('common.planned')}: <strong className="text-zinc-200">{formatRp(item.estimated_price)}</strong>
                                </span>
                                {item.actual_price > 0 && (
                                  <span>
                                    · {t('seserahan.totalSpent')}: <strong className="text-emerald-400">{formatRp(item.actual_price)}</strong>
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {item.link && (
                                  <a
                                    href={item.link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 transition-colors"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    <span>{storeLabel}</span>
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleCycleStatus(item)}
                                  className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border transition-all active:scale-95 ${stMeta.cls}`}
                                  title="Tap to cycle status"
                                >
                                  {stMeta.label}
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add Section Modal (Portaled above nav) */}
      {showSectionModal && createPortal(
        <div className="modal-overlay" onClick={() => setShowSectionModal(false)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">
                {t('seserahan.addSection')} ({phaseLabel})
              </h3>
              <button
                type="button"
                onClick={() => setShowSectionModal(false)}
                className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddSection} className="space-y-3">
              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {t('seserahan.sectionName')}
                </label>
                <input
                  type="text"
                  value={newSectionName}
                  onChange={(e) => setNewSectionName(e.target.value)}
                  placeholder={t('seserahan.sectionPlaceholder')}
                  className="input-field text-sm"
                  maxLength={80}
                  autoFocus
                  required
                />
              </div>
              <div className="flex gap-2.5 pt-2">
                <button type="button" onClick={() => setShowSectionModal(false)} className="btn-secondary flex-1 text-xs">
                  {t('common.cancel')}
                </button>
                <button type="submit" disabled={savingSection} className="btn-primary flex-1 text-xs disabled:opacity-50">
                  <Check className="w-3.5 h-3.5" />
                  <span>{savingSection ? t('common.saving') : t('common.save')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Add / Edit Item Modal (Portaled above nav) */}
      {itemModal && createPortal(
        <div className="modal-overlay" onClick={() => setItemModal(null)}>
          <div className="modal-sheet space-y-4 max-h-[88vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">
                {itemModal.mode === 'edit' ? t('seserahan.editItem') : t('seserahan.addItem')}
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
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Phase</label>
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
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {t('seserahan.sectionName')}
                  </label>
                  <select
                    value={sectionNamesForForm.includes(itemForm.section) ? itemForm.section : '__new__'}
                    onChange={(e) => {
                      const val = e.target.value;
                      setItemForm({
                        ...itemForm,
                        section: val,
                        customSection: val === '__new__' ? itemForm.customSection : ''
                      });
                    }}
                    className="input-field text-xs"
                  >
                    {sectionNamesForForm.map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                    <option value="__new__">+ {t('seserahan.addSection')}...</option>
                  </select>
                </div>
              </div>

              {(!sectionNamesForForm.includes(itemForm.section) || itemForm.section === '__new__') && (
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {t('seserahan.sectionName')}
                  </label>
                  <input
                    type="text"
                    value={itemForm.customSection}
                    onChange={(e) => setItemForm({ ...itemForm, section: '__new__', customSection: e.target.value })}
                    placeholder={t('seserahan.sectionPlaceholder')}
                    className="input-field text-xs"
                    required
                  />
                </div>
              )}

              <div className="grid grid-cols-4 gap-2.5">
                <div className="col-span-3">
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {t('seserahan.itemName')}
                  </label>
                  <input
                    type="text"
                    value={itemForm.item_name}
                    onChange={(e) => setItemForm({ ...itemForm, item_name: e.target.value })}
                    placeholder={t('seserahan.itemPlaceholder')}
                    className="input-field text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {t('seserahan.quantity')}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="999"
                    value={itemForm.quantity}
                    onChange={(e) => setItemForm({ ...itemForm, quantity: e.target.value })}
                    className="input-field text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {t('seserahan.estimatedPrice')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={itemForm.estimated_price}
                    onChange={(e) => setItemForm({ ...itemForm, estimated_price: e.target.value })}
                    placeholder="0"
                    className="input-field text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {t('seserahan.actualPrice')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={itemForm.actual_price}
                    onChange={(e) => setItemForm({ ...itemForm, actual_price: e.target.value })}
                    placeholder="0"
                    className="input-field text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">Status</label>
                <select
                  value={itemForm.status}
                  onChange={(e) => setItemForm({ ...itemForm, status: e.target.value })}
                  className="input-field text-xs"
                >
                  <option value="planned">{t('seserahan.statusPlanned')}</option>
                  <option value="bought">{t('seserahan.statusBought')}</option>
                  <option value="wrapped">{t('seserahan.statusWrapped')}</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {t('seserahan.ecommerceLink')} ({t('common.optional')})
                </label>
                <input
                  type="url"
                  value={itemForm.link}
                  onChange={(e) => setItemForm({ ...itemForm, link: e.target.value })}
                  placeholder={t('seserahan.linkPlaceholder')}
                  className="input-field text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {t('common.remark')} ({t('common.optional')})
                </label>
                <textarea
                  rows={2}
                  value={itemForm.notes}
                  onChange={(e) => setItemForm({ ...itemForm, notes: e.target.value })}
                  placeholder={t('seserahan.remarkPlaceholder')}
                  className="input-field text-xs resize-none"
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
