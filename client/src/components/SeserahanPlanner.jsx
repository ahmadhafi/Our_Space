import { useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus, FolderPlus, Pencil, Trash2, X, Check, ExternalLink,
  Sparkles, Gift, ShoppingBag, MessageSquare, LayoutGrid, Table2,
  Shirt, BookOpen, Droplets, Heart, Watch, Package, Store, Tag,
  Camera, Wallet, CheckCircle2
} from 'lucide-react';
import { apiPost, apiPut, apiDelete } from '../hooks/useApi';
import { compressImage } from '../hooks/useImageCompress';
import { getMediaUrl } from '../utils/media';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';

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

function getCategoryIcon(name = '') {
  const n = name.toLowerCase();
  if (n.includes('ibadah') || n.includes('quran') || n.includes('sholat') || n.includes('prayer')) return BookOpen;
  if (n.includes('pakaian') || n.includes('fashion') || n.includes('busana') || n.includes('baju') || n.includes('attire') || n.includes('cloth')) return Shirt;
  if (n.includes('makeup') || n.includes('riasan') || n.includes('perhiasan') || n.includes('mahar') || n.includes('jewelry') || n.includes('dowry')) return Sparkles;
  if (n.includes('skincare') || n.includes('bodycare') || n.includes('haircare') || n.includes('parfum') || n.includes('perawatan')) return Droplets;
  if (n.includes('aksesoris') || n.includes('accessories') || n.includes('jam') || n.includes('watch') || n.includes('sepatu') || n.includes('tas')) return Watch;
  if (n.includes('box') || n.includes('hias') || n.includes('kotak') || n.includes('wrap')) return Package;
  if (n.includes('dalam') || n.includes('piyama') || n.includes('loungewear') || n.includes('sleepwear')) return Heart;
  return Gift;
}

function getSectionDisplayName(name, tr) {
  const map = {
    'Pakaian': tr('Attire', 'Pakaian'),
    'Attire': tr('Attire', 'Pakaian'),
    'Perlengkapan Ibadah': tr('Prayer Essentials', 'Perlengkapan Ibadah'),
    'Prayer Essentials': tr('Prayer Essentials', 'Perlengkapan Ibadah'),
    'Makeup': tr('Makeup', 'Riasan'),
    'Riasan': tr('Makeup', 'Riasan'),
    'Skincare': tr('Skincare', 'Perawatan Kulit'),
    'Perawatan Kulit': tr('Skincare', 'Perawatan Kulit'),
    'Bodycare & Haircare': tr('Bodycare & Haircare', 'Perawatan Tubuh & Rambut'),
    'Perawatan Tubuh & Rambut': tr('Bodycare & Haircare', 'Perawatan Tubuh & Rambut'),
    'Skincare, Bodycare & Haircare': tr('Skincare, Bodycare & Haircare', 'Perawatan Kulit, Tubuh & Rambut'),
    'Perawatan Kulit, Tubuh & Rambut': tr('Skincare, Bodycare & Haircare', 'Perawatan Kulit, Tubuh & Rambut'),
    'Pakaian Dalam': tr('Loungewear & Essentials', 'Pakaian Dalam'),
    'Loungewear & Essentials': tr('Loungewear & Essentials', 'Pakaian Dalam'),
    'Aksesoris': tr('Accessories', 'Aksesoris'),
    'Accessories': tr('Accessories', 'Aksesoris'),
    'Hias Box': tr('Gift Box Styling', 'Hias Kotak'),
    'Hias Kotak': tr('Gift Box Styling', 'Hias Kotak'),
    'Gift Box Styling': tr('Gift Box Styling', 'Hias Kotak'),
    'Seserahan': tr('Gifts & Essentials', 'Seserahan'),
    'General': tr('General', 'Umum')
  };
  return map[name] || name;
}

export default function SeserahanPlanner({ seserahanData, onRefresh, onCelebrate }) {
  const { toast, confirm, openLightbox } = useUi();
  const { lang, t, tr } = useLanguage();
  const photoInputRef = useRef(null);
  const [photoTargetId, setPhotoTargetId] = useState(null);
  const [uploadingPhotoId, setUploadingPhotoId] = useState(null);
  const [syncingItemId, setSyncingItemId] = useState(null);

  const allItems = seserahanData?.items || [];
  const savedSections = seserahanData?.sections || [];
  const summary = seserahanData?.summary || {
    overall: { totalItems: 0, orderedItems: 0, checkedItems: 0, totalPlanned: 0, totalActual: 0, variance: 0, remainingNeeded: 0, progressPct: 0 },
    lamaran: { totalItems: 0, orderedItems: 0, checkedItems: 0, totalPlanned: 0, totalActual: 0, variance: 0, remainingNeeded: 0, progressPct: 0 },
    wedding: { totalItems: 0, orderedItems: 0, checkedItems: 0, totalPlanned: 0, totalActual: 0, variance: 0, remainingNeeded: 0, progressPct: 0 }
  };

  const [activePhase, setActivePhase] = useState('lamaran'); // 'lamaran' | 'wedding'
  const [activeRecipient, setActiveRecipient] = useState('bride'); // 'bride' | 'groom' | 'all'
  const [viewMode, setViewMode] = useState('cards'); // 'cards' | 'table'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'ordered' | 'done'
  const [seeding, setSeeding] = useState(false);

  // Add Category / Section Modal
  const [showSectionModal, setShowSectionModal] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [savingSection, setSavingSection] = useState(false);

  // Add / Edit Item Modal
  const [itemModal, setItemModal] = useState(null); // null | { mode: 'add' | 'edit', item?: object }
  const [itemForm, setItemForm] = useState({
    event_phase: 'lamaran',
    recipient: 'bride',
    section: '',
    customSection: '',
    item_name: '',
    brand: '',
    quantity: '1',
    estimated_price: '',
    actual_price: '',
    status: 'planned',
    purchase_type: 'online',
    link: '',
    notes: ''
  });
  const [savingItem, setSavingItem] = useState(false);

  const STATUS_META = {
    planned: { label: t('seserahan.statusPlanned'), cls: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30' },
    ordered: { label: t('seserahan.statusOrdered'), cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35' },
    bought: { label: t('seserahan.statusBought'), cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' },
    wrapped: { label: t('seserahan.statusWrapped'), cls: 'bg-purple-500/15 text-purple-300 border-purple-500/35' }
  };

  // Items matching active phase + recipient
  const scopedItems = useMemo(() => {
    return allItems.filter((i) => {
      if ((i.event_phase || 'lamaran') !== activePhase) return false;
      if (activeRecipient !== 'all' && (i.recipient || 'bride') !== activeRecipient) return false;
      return true;
    });
  }, [allItems, activePhase, activeRecipient]);

  // Compute live stats for current phase + recipient scope
  const scopeStats = useMemo(() => {
    const totalItems = scopedItems.length;
    const orderedItems = scopedItems.filter((i) => i.status === 'ordered').length;
    const checkedItems = scopedItems.filter((i) => i.status === 'bought' || i.status === 'wrapped').length;
    const totalPlanned = scopedItems.reduce((s, i) => s + Number(i.estimated_price || 0), 0);
    const totalActual = scopedItems.reduce((s, i) => s + Number(i.actual_price || 0), 0);
    const realizedBudget = scopedItems
      .filter((i) => Number(i.actual_price || 0) > 0)
      .reduce((s, i) => s + Number(i.estimated_price || 0), 0);
    const variance = realizedBudget - totalActual;
    const remainingNeeded = scopedItems.reduce((s, i) => {
      if (i.status === 'bought' || i.status === 'wrapped') return s;
      return s + Math.max(0, Number(i.estimated_price || 0) - Number(i.actual_price || 0));
    }, 0);
    const progressPct = totalItems > 0 ? Math.round((checkedItems / totalItems) * 100) : 0;
    return { totalItems, orderedItems, checkedItems, totalPlanned, totalActual, variance, remainingNeeded, progressPct };
  }, [scopedItems]);

  // Recipient counts inside active phase
  const recipientCounts = useMemo(() => {
    const phaseOnly = allItems.filter((i) => (i.event_phase || 'lamaran') === activePhase);
    const bride = phaseOnly.filter((i) => (i.recipient || 'bride') === 'bride');
    const groom = phaseOnly.filter((i) => i.recipient === 'groom');
    return {
      brideTotal: bride.length,
      brideDone: bride.filter((i) => i.status === 'bought' || i.status === 'wrapped').length,
      groomTotal: groom.length,
      groomDone: groom.filter((i) => i.status === 'bought' || i.status === 'wrapped').length,
      allTotal: phaseOnly.length
    };
  }, [allItems, activePhase]);

  // Grouped Category Boxes
  const categoryGroups = useMemo(() => {
    const map = new Map();
    for (const s of savedSections) {
      if ((s.event_phase || 'lamaran') !== activePhase) continue;
      if (activeRecipient !== 'all' && (s.recipient || 'bride') !== activeRecipient) continue;
      const key = activeRecipient === 'all' ? `${s.recipient || 'bride'}::${s.name}` : s.name;
      map.set(key, { id: s.id, name: s.name, recipient: s.recipient || 'bride', items: [] });
    }
    for (const item of scopedItems) {
      const secName = item.section || item.category || 'Seserahan';
      const rec = item.recipient || 'bride';
      const key = activeRecipient === 'all' ? `${rec}::${secName}` : secName;
      if (!map.has(key)) {
        map.set(key, { id: null, name: secName, recipient: rec, items: [] });
      }
      map.get(key).items.push(item);
    }
    return Array.from(map.values());
  }, [savedSections, scopedItems, activePhase, activeRecipient]);

  const sectionNamesForForm = useMemo(() => {
    const names = new Set();
    for (const s of savedSections) {
      if ((s.event_phase || 'lamaran') === itemForm.event_phase && (s.recipient || 'bride') === itemForm.recipient) {
        names.add(s.name);
      }
    }
    for (const i of allItems) {
      if ((i.event_phase || 'lamaran') === itemForm.event_phase && (i.recipient || 'bride') === itemForm.recipient) {
        names.add(i.section || i.category || 'Seserahan');
      }
    }
    if (names.size === 0) {
      const defaults =
        itemForm.recipient === 'groom'
          ? (lang === 'id'
              ? ['Pakaian', 'Perlengkapan Ibadah', 'Perawatan Kulit, Tubuh & Rambut', 'Aksesoris', 'Hias Kotak']
              : ['Attire', 'Prayer Essentials', 'Skincare, Bodycare & Haircare', 'Accessories', 'Gift Box Styling'])
          : (lang === 'id'
              ? ['Pakaian', 'Perlengkapan Ibadah', 'Riasan', 'Perawatan Kulit', 'Perawatan Tubuh & Rambut', 'Pakaian Dalam']
              : ['Attire', 'Prayer Essentials', 'Makeup', 'Skincare', 'Bodycare & Haircare', 'Loungewear & Essentials']);
      defaults.forEach((n) => names.add(n));
    }
    return Array.from(names);
  }, [savedSections, allItems, itemForm.event_phase, itemForm.recipient, lang]);

  const phaseLabel = activePhase === 'wedding' ? t('seserahan.phaseWedding') : t('seserahan.phaseLamaran');
  const recipientLabel =
    activeRecipient === 'groom'
      ? t('seserahan.groom')
      : activeRecipient === 'bride'
      ? t('seserahan.bride')
      : t('seserahan.allRecipients');

  const handleAddSection = async (e) => {
    e.preventDefault();
    if (!newSectionName.trim()) return;
    setSavingSection(true);
    try {
      await apiPost('/api/wedding/seserahan/sections', {
        event_phase: activePhase,
        recipient: activeRecipient === 'groom' ? 'groom' : 'bride',
        name: newSectionName.trim()
      });
      setNewSectionName('');
      setShowSectionModal(false);
      toast.success(tr('Category added', 'Kategori ditambahkan'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingSection(false);
    }
  };

  const handleDeleteEmptySection = async (sec) => {
    if (!sec?.id) return;
    try {
      await apiDelete(`/api/wedding/seserahan/sections/${sec.id}`);
      toast.success(tr('Category deleted', 'Kategori dihapus'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openAddItemModal = (defaultSection = '', defaultRec = null) => {
    const rec = defaultRec || (activeRecipient === 'groom' ? 'groom' : 'bride');
    const firstSec = defaultSection || categoryGroups[0]?.name || tr('Attire', 'Pakaian');
    setItemForm({
      event_phase: activePhase,
      recipient: rec,
      section: firstSec,
      customSection: '',
      item_name: '',
      brand: '',
      quantity: '1',
      estimated_price: '',
      actual_price: '',
      status: 'planned',
      purchase_type: 'online',
      link: '',
      notes: ''
    });
    setItemModal({ mode: 'add' });
  };

  const openEditItemModal = (item) => {
    setItemForm({
      event_phase: item.event_phase || 'lamaran',
      recipient: item.recipient || 'bride',
      section: item.section || item.category || 'Seserahan',
      customSection: '',
      item_name: item.item_name || '',
      brand: item.brand || '',
      quantity: String(item.quantity || 1),
      estimated_price: String(item.estimated_price || 0),
      actual_price: String(item.actual_price || 0),
      status: item.status || 'planned',
      purchase_type: item.purchase_type === 'offline' ? 'offline' : 'online',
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
        ? itemForm.customSection.trim() || tr('General', 'Seserahan')
        : itemForm.section.trim() || tr('General', 'Seserahan');

    setSavingItem(true);
    try {
      const payload = {
        event_phase: itemForm.event_phase,
        recipient: itemForm.recipient,
        section: resolvedSection,
        category: resolvedSection,
        item_name: itemForm.item_name.trim(),
        brand: itemForm.brand.trim(),
        quantity: Math.max(1, parseInt(itemForm.quantity || '1', 10) || 1),
        estimated_price: Math.max(0, parseInt(itemForm.estimated_price || '0', 10) || 0),
        actual_price: Math.max(0, parseInt(itemForm.actual_price || '0', 10) || 0),
        status: itemForm.status,
        purchase_type: itemForm.purchase_type,
        link: itemForm.purchase_type === 'offline' ? '' : itemForm.link.trim(),
        notes: itemForm.notes.trim()
      };

      if (itemModal?.mode === 'edit' && itemModal.item?.id) {
        await apiPut(`/api/wedding/seserahan/${itemModal.item.id}`, payload);
      } else {
        await apiPost('/api/wedding/seserahan', payload);
      }

      setItemModal(null);
      toast.success(tr('Item saved', 'Item disimpan'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingItem(false);
    }
  };

  const handleStatusChange = async (item, nextStatus) => {
    try {
      await apiPut(`/api/wedding/seserahan/${item.id}`, { status: nextStatus });
      if ((nextStatus === 'bought' || nextStatus === 'wrapped') && onCelebrate) {
        onCelebrate();
      }
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleToggleCheck = async (item) => {
    const isDone = item.status === 'bought' || item.status === 'wrapped';
    await handleStatusChange(item, isDone ? 'planned' : 'bought');
  };

  const handleSyncExpense = async (item) => {
    setSyncingItemId(item.id);
    try {
      const res = await apiPost(`/api/wedding/seserahan/${item.id}/sync-expense`, {});
      if (res?.alreadySynced) {
        toast.info(tr('Already recorded in Wedding Cashflow', 'Sudah tercatat di Arus Kas Pernikahan'));
      } else {
        toast.success(
          tr('Recorded {amount} to Wedding Cashflow!', '{amount} dicatat ke Arus Kas Pernikahan!', {
            amount: formatRp(res?.transaction?.amount || item.actual_price || item.estimated_price)
          })
        );
        if (onCelebrate) onCelebrate();
      }
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSyncingItemId(null);
    }
  };

  const triggerPhotoUpload = (itemId) => {
    setPhotoTargetId(itemId);
    setTimeout(() => photoInputRef.current?.click(), 0);
  };

  const handlePhotoSelected = async (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!file || !photoTargetId) return;
    setUploadingPhotoId(photoTargetId);
    try {
      const compressed = await compressImage(file, 0.82, 1200);
      const fd = new FormData();
      fd.append('file', compressed, compressed.name || 'product.jpg');
      await apiPost(`/api/wedding/seserahan/${photoTargetId}/photo`, fd);
      toast.success(tr('Photo saved!', 'Foto tersimpan!'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploadingPhotoId(null);
      setPhotoTargetId(null);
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
      toast.success(tr('Item deleted', 'Item dihapus'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSeedTemplate = async (targetRecipient) => {
    setSeeding(true);
    try {
      const res = await apiPost('/api/wedding/seserahan/seed-template', {
        event_phase: activePhase,
        recipient: targetRecipient
      });
      toast.success(
        tr('Loaded {count} starter items!', '{count} item templat berhasil dimuat!', {
          count: res?.count || ''
        })
      );
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSeeding(false);
    }
  };

  const filterItem = (item) => {
    const isDone = item.status === 'bought' || item.status === 'wrapped';
    if (statusFilter === 'pending') return item.status === 'planned';
    if (statusFilter === 'ordered') return item.status === 'ordered';
    if (statusFilter === 'done') return isDone;
    return true;
  };

  return (
    <div className="space-y-4">
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoSelected}
        className="hidden"
      />
      {/* Main Header + Controls */}
      <div className="app-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2.5 pb-3 border-b border-white/[0.07]">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Gift className="w-4 h-4 shrink-0" style={{ color: 'var(--color-accent)' }} />
              <span>{t('seserahan.title')}</span>
            </h3>
            <p className="text-[11px] text-zinc-500 mt-0.5">{t('seserahan.subtitle')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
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

        {/* Combined Grand Total Strip (Lamaran + Wedding) */}
        <div className="rounded-2xl p-3.5 bg-white/[0.03] border border-white/[0.07] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
              {t('seserahan.combinedOverview')}
            </span>
            <div className="flex items-center gap-2 tabular-nums">
              <span className="text-[11px] text-zinc-400">
                {tr('Actual', 'Realisasi')}: <strong className="text-emerald-400">{formatRp(summary.overall.totalActual)}</strong>
              </span>
              <span className="text-zinc-600">/</span>
              <span className="text-sm font-bold whitespace-nowrap" style={{ color: 'var(--color-accent)' }}>
                {formatRp(summary.overall.totalPlanned)}
              </span>
            </div>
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

        {/* Row 1: Phase Tabs (Lamaran vs Wedding) */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black/35 border border-white/[0.08]">
          {(['lamaran', 'wedding']).map((ph) => {
            const active = activePhase === ph;
            const st = ph === 'wedding' ? summary.wedding : summary.lamaran;
            return (
              <button
                key={ph}
                type="button"
                onClick={() => setActivePhase(ph)}
                className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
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

        {/* Row 2: Bride vs Groom Switcher + Cards/Sheet View Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] overflow-x-auto scrollbar-hide">
            {[
              { id: 'bride', label: t('seserahan.bride'), count: `${recipientCounts.brideDone}/${recipientCounts.brideTotal}` },
              { id: 'groom', label: t('seserahan.groom'), count: `${recipientCounts.groomDone}/${recipientCounts.groomTotal}` },
              { id: 'all', label: t('seserahan.allRecipients'), count: `${recipientCounts.allTotal}` }
            ].map((tab) => {
              const active = activeRecipient === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveRecipient(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                    active ? 'bg-white/15 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/30 text-zinc-300 tabular-nums">
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Cards vs Sheet (Table) View Toggle */}
          <div className="inline-flex items-center p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-all ${
                viewMode === 'cards' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{t('seserahan.cardView')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-all ${
                viewMode === 'table' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>{t('seserahan.tableView')}</span>
            </button>
          </div>
        </div>

        {/* Budget vs Actual vs Variance 3-Metric Cards (Zero Overflow) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5 text-xs">
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">
              {t('seserahan.totalNeeded')}
            </span>
            <span className="text-sm font-bold text-white tabular-nums whitespace-nowrap">
              {formatRp(scopeStats.totalPlanned)}
            </span>
          </div>
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">
              {t('seserahan.totalSpent')}
            </span>
            <span className="text-sm font-bold text-emerald-400 tabular-nums whitespace-nowrap">
              {formatRp(scopeStats.totalActual)}
            </span>
          </div>
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">
              {scopeStats.totalActual > 0
                ? (scopeStats.variance >= 0 ? t('seserahan.savingsLabel') : t('seserahan.overLabel'))
                : t('seserahan.stillNeeded')}
            </span>
            <span
              className={`text-sm font-bold tabular-nums whitespace-nowrap ${
                scopeStats.totalActual > 0
                  ? (scopeStats.variance >= 0 ? 'text-emerald-300' : 'text-rose-400')
                  : 'text-amber-300'
              }`}
            >
              {scopeStats.totalActual > 0
                ? `${scopeStats.variance >= 0 ? '+' : '-'}${formatRp(Math.abs(scopeStats.variance))}`
                : formatRp(scopeStats.remainingNeeded)}
            </span>
          </div>
        </div>

        {/* Checklist Progress Bar + Status Filters */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
            <span className="text-zinc-400">
              {t('seserahan.checkedProgress')} · <strong className="text-zinc-200">{recipientLabel}</strong>
            </span>
            <span className="font-semibold text-zinc-100 tabular-nums">
              {t('seserahan.doneCount', { done: scopeStats.checkedItems, total: scopeStats.totalItems })}
              {scopeStats.orderedItems > 0 ? ` · ${t('seserahan.inOrder', { count: scopeStats.orderedItems })}` : ''}
              {' · '}{scopeStats.progressPct}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${scopeStats.progressPct}%`, background: 'var(--color-accent)' }}
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pt-1">
            {[
              { id: 'all', label: t('seserahan.filterAll') },
              { id: 'pending', label: t('seserahan.filterUnchecked') },
              { id: 'ordered', label: t('seserahan.filterOrdered') },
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
      </div>

      {/* Empty State with 1-Tap Curated Bride / Groom Template Loader */}
      {categoryGroups.length === 0 ? (
        <div className="app-card p-8 text-center space-y-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] flex items-center justify-center mx-auto">
            <ShoppingBag className="w-6 h-6" style={{ color: 'var(--color-accent)' }} />
          </div>
          <div>
            <h4 className="font-bold text-sm text-zinc-100">
              {t('seserahan.emptyPhase', { phase: phaseLabel, recipient: recipientLabel })}
            </h4>
            <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
              {tr(
                'Start instantly with our curated starter checklist (Attire, Prayer Essentials, Makeup, Skincare, Accessories, Gift Box Styling) or add your own custom categories.',
                'Mulai cepat dengan templat daftar kebutuhan pilihan (Pakaian, Perlengkapan Ibadah, Riasan, Perawatan Kulit, Aksesoris, Hias Kotak) atau tambahkan kategori sendiri.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {(activeRecipient === 'bride' || activeRecipient === 'all') && (
              <button
                type="button"
                onClick={() => handleSeedTemplate('bride')}
                disabled={seeding}
                className="btn-primary text-xs"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{seeding ? t('common.loading') : t('seserahan.loadTemplateBride')}</span>
              </button>
            )}
            {(activeRecipient === 'groom' || activeRecipient === 'all') && (
              <button
                type="button"
                onClick={() => handleSeedTemplate('groom')}
                disabled={seeding}
                className={activeRecipient === 'groom' ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{seeding ? t('common.loading') : t('seserahan.loadTemplateGroom')}</span>
              </button>
            )}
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
      ) : viewMode === 'table' ? (
        /* ─────────────────────── COMPACT SHEET / TABLE VIEW (Excel-inspired!) ─────────────────────── */
        <div className="app-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[680px]">
              <thead>
                <tr className="bg-white/[0.05] text-[10px] uppercase tracking-wider text-zinc-400 border-b border-white/[0.08]">
                  <th className="py-3 px-3 w-10 text-center">#</th>
                  <th className="py-3 px-3">{tr('Detail', 'Detail')}</th>
                  <th className="py-3 px-3 w-28">{tr('Status', 'Status')}</th>
                  <th className="py-3 px-3 w-32">{t('seserahan.brand')}</th>
                  <th className="py-3 px-3 text-right w-28">{tr('Budget', 'Anggaran')}</th>
                  <th className="py-3 px-3 text-right w-28">{tr('Actual', 'Realisasi')}</th>
                  <th className="py-3 px-3 w-28">{tr('Link / Store', 'Tautan / Toko')}</th>
                  <th className="py-3 px-2 w-16 text-right">{tr('Act', 'Aksi')}</th>
                </tr>
              </thead>
              <tbody>
                {categoryGroups.map((sec, secIdx) => {
                  const visibleItems = sec.items.filter(filterItem);
                  if (statusFilter !== 'all' && visibleItems.length === 0) return null;
                  const secBudget = sec.items.reduce((s, i) => s + Number(i.estimated_price || 0), 0);
                  const secActual = sec.items.reduce((s, i) => s + Number(i.actual_price || 0), 0);
                  const secDone = sec.items.filter((i) => i.status === 'bought' || i.status === 'wrapped').length;
                  const allBoxDone = sec.items.length > 0 && secDone === sec.items.length;
                  const IconComp = getCategoryIcon(sec.name);
                  const secDisplayName = getSectionDisplayName(sec.name, tr);

                  return [
                    <tr key={`hdr-${sec.recipient}-${sec.name}`} className="bg-white/[0.03] border-t border-b border-white/[0.08]">
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`w-5 h-5 rounded-md inline-flex items-center justify-center text-[10px] font-bold ${
                            allBoxDone ? 'bg-emerald-500 text-black' : 'bg-white/10 text-zinc-300'
                          }`}
                        >
                          {allBoxDone ? '✓' : secIdx + 1}
                        </span>
                      </td>
                      <td colSpan={6} className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <IconComp className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--color-accent)' }} />
                          <span className="font-bold text-white">{secDisplayName}</span>
                          {activeRecipient === 'all' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-zinc-300">
                              {sec.recipient === 'groom' ? tr('Groom', 'Pria') : tr('Bride', 'Wanita')}
                            </span>
                          )}
                          <span className="text-[10px] text-zinc-400 tabular-nums">({secDone}/{sec.items.length})</span>
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => openAddItemModal(sec.name, sec.recipient)}
                          className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                          title={t('seserahan.addItem')}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>,
                    ...visibleItems.map((item) => {
                      const stMeta = STATUS_META[item.status] || STATUS_META.planned;
                      const storeLabel = detectStoreLabel(item.link, t('seserahan.openLink'));
                      return (
                        <tr key={item.id} className="border-b border-white/[0.05] hover:bg-white/[0.02]">
                          <td className="py-2 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={item.status === 'bought' || item.status === 'wrapped'}
                              onChange={() => handleToggleCheck(item)}
                              className="w-4 h-4 rounded accent-pink-400 cursor-pointer"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <p className={`font-medium ${item.status === 'bought' || item.status === 'wrapped' ? 'line-through text-zinc-500' : 'text-zinc-100'}`}>
                              {item.item_name}{item.quantity > 1 ? ` (${item.quantity})` : ''}
                            </p>
                            {item.notes && <p className="text-[10px] text-zinc-500 truncate max-w-[200px]">{item.notes}</p>}
                          </td>
                          <td className="py-2 px-3">
                            <select
                              value={item.status}
                              onChange={(e) => handleStatusChange(item, e.target.value)}
                              className={`text-[10px] font-semibold px-2 py-1 rounded-full border cursor-pointer focus:outline-none ${stMeta.cls}`}
                              style={{ backgroundColor: 'rgba(20,18,25,0.9)' }}
                            >
                              <option value="planned">{t('seserahan.statusPlanned')}</option>
                              <option value="ordered">{t('seserahan.statusOrdered')}</option>
                              <option value="bought">{t('seserahan.statusBought')}</option>
                              <option value="wrapped">{t('seserahan.statusWrapped')}</option>
                            </select>
                          </td>
                          <td className="py-2 px-3 text-zinc-300 truncate max-w-[130px]">{item.brand || '—'}</td>
                          <td className="py-2 px-3 text-right tabular-nums text-zinc-200 whitespace-nowrap">
                            {item.estimated_price > 0 ? formatRp(item.estimated_price) : '—'}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums text-emerald-400 font-semibold whitespace-nowrap">
                            {item.actual_price > 0 ? formatRp(item.actual_price) : '—'}
                          </td>
                          <td className="py-2 px-3">
                            {item.purchase_type === 'offline' ? (
                              <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-white/[0.08] text-zinc-300">
                                <Store className="w-3 h-3" /> {tr('Offline', 'Toko Langsung')}
                              </span>
                            ) : item.link ? (
                              <a
                                href={item.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] text-sky-300 hover:underline font-medium"
                              >
                                <ExternalLink className="w-3 h-3" />
                                {storeLabel}
                              </a>
                            ) : (
                              <span className="text-zinc-600">—</span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-right">
                            <div className="inline-flex items-center gap-0.5">
                              <button type="button" onClick={() => openEditItemModal(item)} className="p-1 text-zinc-500 hover:text-white" aria-label={t('common.edit')}>
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button type="button" onClick={() => handleDeleteItem(item)} className="p-1 text-zinc-500 hover:text-rose-400" aria-label={t('common.delete')}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }),
                    <tr key={`tot-${sec.recipient}-${sec.name}`} className="bg-amber-500/[0.07] border-b border-white/[0.08] font-bold">
                      <td colSpan={4} className="py-2 px-3 text-right text-[11px] text-amber-200/90">
                        {t('seserahan.sectionSubtotal')} {secDisplayName}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-amber-100 whitespace-nowrap">
                        {formatRp(secBudget)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-emerald-300 whitespace-nowrap">
                        {formatRp(secActual)}
                      </td>
                      <td colSpan={2} className="py-2 px-3 text-[10px] tabular-nums text-zinc-400">
                        {secActual > 0 && (
                          <span className={secBudget - secActual >= 0 ? 'text-emerald-300' : 'text-rose-400'}>
                            {secBudget - secActual >= 0
                              ? tr('Saved {amt}', 'Hemat {amt}', { amt: formatRp(secBudget - secActual) })
                              : tr('Over {amt}', 'Lebih {amt}', { amt: formatRp(secActual - secBudget) })}
                          </span>
                        )}
                      </td>
                    </tr>
                  ];
                })}
              </tbody>
              <tfoot>
                <tr className="bg-white/[0.08] font-extrabold text-white border-t-2 border-white/15">
                  <td colSpan={4} className="py-3 px-3 text-right uppercase tracking-wider text-[11px]">
                    {tr('Grand Total ({recipient})', 'Total Semua ({recipient})', { recipient: recipientLabel })}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">{formatRp(scopeStats.totalPlanned)}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-emerald-400 whitespace-nowrap">{formatRp(scopeStats.totalActual)}</td>
                  <td colSpan={2} className="py-3 px-3 text-[11px] tabular-nums">
                    {scopeStats.totalActual > 0 && (
                      <span className={scopeStats.variance >= 0 ? 'text-emerald-300' : 'text-rose-400'}>
                        {scopeStats.variance >= 0 ? `+${formatRp(scopeStats.variance)}` : `-${formatRp(Math.abs(scopeStats.variance))}`}
                      </span>
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : (
        /* ─────────────────────── MOBILE-FIRST CATEGORY BOX CARDS VIEW ─────────────────────── */
        <div className="space-y-3.5">
          {categoryGroups.map((sec, secIdx) => {
            const visibleItems = sec.items.filter(filterItem);
            if (statusFilter !== 'all' && visibleItems.length === 0) return null;

            const secDone = sec.items.filter((i) => i.status === 'bought' || i.status === 'wrapped').length;
            const secOrdered = sec.items.filter((i) => i.status === 'ordered').length;
            const secBudget = sec.items.reduce((s, i) => s + Number(i.estimated_price || 0), 0);
            const secActual = sec.items.reduce((s, i) => s + Number(i.actual_price || 0), 0);
            const secRealizedBudget = sec.items
              .filter((i) => Number(i.actual_price || 0) > 0)
              .reduce((s, i) => s + Number(i.estimated_price || 0), 0);
            const secDiff = secRealizedBudget - secActual;
            const allBoxDone = sec.items.length > 0 && secDone === sec.items.length;
            const IconComp = getCategoryIcon(sec.name);
            const secDisplayName = getSectionDisplayName(sec.name, tr);

            return (
              <div key={`${sec.recipient}-${sec.name}`} className="app-card overflow-hidden">
                {/* Category Box Header (Matches spreadsheet's No + Box Checklist + Category + Icon) */}
                <div className="p-4 bg-white/[0.02] border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${
                        allBoxDone
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : 'bg-white/[0.05] border-white/10 text-zinc-200'
                      }`}
                    >
                      {allBoxDone ? <Check className="w-5 h-5 stroke-[2.5]" /> : <IconComp className="w-5 h-5" style={{ color: 'var(--color-accent)' }} />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-zinc-400 tabular-nums">
                          #{secIdx + 1}
                        </span>
                        <h4 className="font-bold text-sm text-white truncate">{secDisplayName}</h4>
                        {activeRecipient === 'all' && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.07] text-zinc-300">
                            {sec.recipient === 'groom' ? tr('Groom', 'Pria') : tr('Bride', 'Wanita')}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                        <span>{t('seserahan.doneCount', { done: secDone, total: sec.items.length })}</span>
                        {secOrdered > 0 && <span className="text-amber-300">· {t('seserahan.inOrder', { count: secOrdered })}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openAddItemModal(sec.name, sec.recipient)}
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

                {/* Items List */}
                {visibleItems.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-4 text-center">{t('seserahan.emptySection')}</p>
                ) : (
                  <div className="divide-y divide-white/[0.06] px-4">
                    {visibleItems.map((item) => {
                      const isDone = item.status === 'bought' || item.status === 'wrapped';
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
                              isDone
                                ? { background: 'var(--color-accent)', borderColor: 'var(--color-accent)', color: '#09090b' }
                                : { borderColor: 'rgba(255,255,255,0.22)', background: 'transparent' }
                            }
                            aria-label={tr('Toggle item status', 'Ubah status item')}
                          >
                            {isDone && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </button>

                          {/* Product Photo Thumbnail (if attached) */}
                          {item.photo_url && (
                            <button
                              type="button"
                              onClick={() => openLightbox(getMediaUrl(item.photo_url))}
                              className="w-12 h-12 rounded-xl overflow-hidden border border-white/15 shrink-0 bg-black/40 hover:scale-105 transition-transform"
                              title={tr('View product photo', 'Lihat foto produk')}
                            >
                              <img
                                src={getMediaUrl(item.photo_url)}
                                alt={item.item_name}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          )}

                          {/* Item Content */}
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className={`text-sm font-semibold break-words ${isDone ? 'line-through text-zinc-500' : 'text-zinc-100'}`}>
                                    {item.item_name}
                                  </span>
                                  {item.quantity > 1 && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/[0.07] text-zinc-300">
                                      ×{item.quantity}
                                    </span>
                                  )}
                                  {item.brand && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-300 border border-white/[0.07]">
                                      <Tag className="w-2.5 h-2.5 text-zinc-400" />
                                      {item.brand}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={uploadingPhotoId === item.id}
                                  onClick={() => triggerPhotoUpload(item.id)}
                                  className="p-1.5 rounded-lg text-zinc-500 hover:text-pink-300 hover:bg-pink-500/10 disabled:opacity-50"
                                  aria-label={t('seserahan.addPhoto')}
                                  title={item.photo_url ? t('seserahan.changePhoto') : t('seserahan.addPhoto')}
                                >
                                  <Camera className="w-3.5 h-3.5" />
                                </button>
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

                            {/* Budget vs Actual + Inline Status Dropdown + Link/Offline + 1-Tap Expense Sync */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-zinc-400 tabular-nums">
                                <span>
                                  {tr('Budget', 'Anggaran')}: <strong className="text-zinc-200">{formatRp(item.estimated_price)}</strong>
                                </span>
                                {item.actual_price > 0 && (
                                  <span>
                                    {tr('Actual', 'Realisasi')}: <strong className="text-emerald-400">{formatRp(item.actual_price)}</strong>
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {item.synced_tx_id ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>{t('seserahan.syncedBadge')}</span>
                                  </span>
                                ) : (item.actual_price > 0 || isDone) && (item.actual_price > 0 || item.estimated_price > 0) ? (
                                  <button
                                    type="button"
                                    disabled={syncingItemId === item.id}
                                    onClick={() => handleSyncExpense(item)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-pink-500/15 text-pink-200 border border-pink-500/30 hover:bg-pink-500/25 transition-colors disabled:opacity-50"
                                    title={tr('Record to Wedding Cashflow', 'Catat ke Arus Kas Pernikahan')}
                                  >
                                    <Wallet className="w-3 h-3" />
                                    <span>{syncingItemId === item.id ? '...' : t('seserahan.syncExpense')}</span>
                                  </button>
                                ) : null}

                                {item.purchase_type === 'offline' ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-white/[0.07] text-zinc-300 border border-white/10">
                                    <Store className="w-3 h-3" />
                                    <span>{tr('Offline', 'Toko Langsung')}</span>
                                  </span>
                                ) : item.link ? (
                                  <a
                                    href={item.link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 transition-colors"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    <span>{storeLabel}</span>
                                  </a>
                                ) : null}

                                {/* 1-Tap Inline Status Dropdown Pill */}
                                <select
                                  value={item.status}
                                  onChange={(e) => handleStatusChange(item, e.target.value)}
                                  className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border cursor-pointer focus:outline-none ${stMeta.cls}`}
                                  style={{ backgroundColor: 'rgba(20,18,25,0.92)' }}
                                  aria-label={tr('Status', 'Status')}
                                >
                                  <option value="planned">{t('seserahan.statusPlanned')}</option>
                                  <option value="ordered">{t('seserahan.statusOrdered')}</option>
                                  <option value="bought">{t('seserahan.statusBought')}</option>
                                  <option value="wrapped">{t('seserahan.statusWrapped')}</option>
                                </select>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Category Subtotal Footer */}
                <div className="px-4 py-2.5 bg-amber-500/[0.06] border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                  <span className="font-bold text-amber-200/90">
                    {t('seserahan.sectionSubtotal')} {secDisplayName}
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-zinc-300">
                      {tr('Budget', 'Anggaran')}: <strong className="text-white">{formatRp(secBudget)}</strong>
                    </span>
                    <span className="text-zinc-300">
                      {tr('Actual', 'Realisasi')}: <strong className="text-emerald-400">{formatRp(secActual)}</strong>
                    </span>
                    {secActual > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          secDiff >= 0 ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {secDiff >= 0
                          ? tr('Saved {amt}', 'Hemat {amt}', { amt: formatRp(secDiff) })
                          : tr('Over {amt}', 'Lebih {amt}', { amt: formatRp(Math.abs(secDiff)) })}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Category Modal (Portaled above nav) */}
      {showSectionModal && createPortal(
        <div className="modal-overlay" onClick={() => setShowSectionModal(false)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">
                {t('seserahan.addSection')} ({phaseLabel} · {activeRecipient === 'groom' ? tr('Groom', 'Pria') : tr('Bride', 'Wanita')})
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
          <div className="modal-sheet space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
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
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('For', 'Untuk')}
                  </label>
                  <select
                    value={itemForm.recipient}
                    onChange={(e) => setItemForm({ ...itemForm, recipient: e.target.value })}
                    className="input-field text-xs"
                  >
                    <option value="bride">{t('seserahan.brideShort')}</option>
                    <option value="groom">{t('seserahan.groomShort')}</option>
                  </select>
                </div>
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
                    <option key={name} value={name}>{getSectionDisplayName(name, tr)}</option>
                  ))}
                  <option value="__new__">+ {t('seserahan.addSection')}...</option>
                </select>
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
                    {t('seserahan.brand')} ({t('common.optional')})
                  </label>
                  <input
                    type="text"
                    value={itemForm.brand}
                    onChange={(e) => setItemForm({ ...itemForm, brand: e.target.value })}
                    placeholder={t('seserahan.brandPlaceholder')}
                    className="input-field text-xs"
                    maxLength={80}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Status</label>
                  <select
                    value={itemForm.status}
                    onChange={(e) => setItemForm({ ...itemForm, status: e.target.value })}
                    className="input-field text-xs"
                  >
                    <option value="planned">{t('seserahan.statusPlanned')}</option>
                    <option value="ordered">{t('seserahan.statusOrdered')}</option>
                    <option value="bought">{t('seserahan.statusBought')}</option>
                    <option value="wrapped">{t('seserahan.statusWrapped')}</option>
                  </select>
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

              {/* Online vs Offline Channel Toggle */}
              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {t('seserahan.channel')}
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/35 border border-white/[0.08]">
                  {(['online', 'offline']).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setItemForm({ ...itemForm, purchase_type: ch })}
                      className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        itemForm.purchase_type === ch ? 'text-[#0b0a0e]' : 'text-zinc-400 hover:text-white'
                      }`}
                      style={itemForm.purchase_type === ch ? { background: 'var(--color-accent)' } : undefined}
                    >
                      {ch === 'online' ? t('seserahan.online') : t('seserahan.offline')}
                    </button>
                  ))}
                </div>
              </div>

              {itemForm.purchase_type === 'online' && (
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
              )}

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
