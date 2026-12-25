import { useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2, X, Check, Image as ImageIcon, Palette, Sparkles, Upload } from 'lucide-react';
import { apiPost, apiDelete } from '../hooks/useApi';
import { compressImage } from '../hooks/useImageCompress';
import { getMediaUrl } from '../utils/media';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';

const MOODBOARD_CATEGORIES = [
  'Decor',
  'Kebaya & Attire',
  'Ring & Mahar',
  'Seserahan',
  'Makeup',
  'Venue',
  'Color Palette',
  'Other'
];

function getMoodboardCategoryLabel(cat, tr) {
  const map = {
    'Decor': tr('Decor', 'Dekorasi'),
    'Kebaya & Attire': tr('Attire & Outfits', 'Kebaya & Busana'),
    'Ring & Mahar': tr('Rings & Dowry', 'Cincin & Mahar'),
    'Seserahan': tr('Gift Trays', 'Seserahan'),
    'Makeup': tr('Makeup', 'Riasan / MUA'),
    'Venue': tr('Venue', 'Lokasi / Gedung'),
    'Color Palette': tr('Color Palette', 'Palet Warna'),
    'Other': tr('Other', 'Lainnya')
  };
  return map[cat] || cat;
}

const QUICK_PALETTES = ['#f472b6', '#e11d48', '#d4af37', '#f5f0e6', '#8b5cf6', '#10b981', '#0f172a', '#a16207'];

export default function WeddingMoodboardTab({ items = [], onRefresh }) {
  const { toast, confirm, openLightbox } = useUi();
  const { t, tr } = useLanguage();
  const fileRef = useRef(null);

  const [phaseFilter, setPhaseFilter] = useState('all'); // 'all' | 'lamaran' | 'wedding'
  const [catFilter, setCatFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    event_phase: 'wedding',
    category: 'Decor',
    title: '',
    palette_hex: '#f472b6',
    usePalette: false,
    notes: ''
  });
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (phaseFilter !== 'all' && item.event_phase !== phaseFilter) return false;
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      return true;
    });
  }, [items, phaseFilter, catFilter]);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (e.target) e.target.value = '';
    const compressed = await compressImage(file, 0.82, 1600);
    setSelectedFile(compressed);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(compressed));
  };

  const resetModal = () => {
    setShowModal(false);
    setForm({ event_phase: 'wedding', category: 'Decor', title: '', palette_hex: '#f472b6', usePalette: false, notes: '' });
    setSelectedFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      toast.error(t('moodboard.pickPhoto'));
      return;
    }
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('image', selectedFile, selectedFile.name || 'inspiration.jpg');
      fd.append('event_phase', form.event_phase);
      fd.append('category', form.category);
      fd.append('title', form.title.trim());
      if (form.usePalette && form.palette_hex) {
        fd.append('palette_hex', form.palette_hex);
      }
      fd.append('notes', form.notes.trim());

      await apiPost('/api/wedding/moodboard', fd);
      toast.success(tr('Inspiration saved!', 'Inspirasi disimpan!'));
      resetModal();
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    const ok = await confirm({
      title: `${t('common.delete')} "${item.title}"?`,
      message: t('moodboard.deleteMsg'),
      confirmText: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/moodboard/${item.id}`);
      toast.success(tr('Inspiration deleted', 'Inspirasi dihapus'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <div className="app-card p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-white/[0.07]">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Palette className="w-4 h-4 shrink-0" style={{ color: 'var(--color-accent)' }} />
              <span>{t('moodboard.title')}</span>
            </h3>
            <p className="text-[11px] text-zinc-500 mt-0.5">{t('moodboard.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="btn-primary text-xs py-2 px-3.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('moodboard.addBtn')}</span>
          </button>
        </div>

        {/* Phase & Category Filters */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'lamaran', 'wedding']).map((ph) => (
            <button
              key={ph}
              type="button"
              onClick={() => setPhaseFilter(ph)}
              className={`chip text-[11px] ${phaseFilter === ph ? 'chip-active' : ''}`}
            >
              {ph === 'all' ? t('common.all') : ph === 'lamaran' ? t('seserahan.phaseLamaran') : t('seserahan.phaseWedding')}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
          <button
            type="button"
            onClick={() => setCatFilter('all')}
            className={`chip text-[11px] ${catFilter === 'all' ? 'chip-active' : ''}`}
          >
            {t('common.all')} ({items.length})
          </button>
          {MOODBOARD_CATEGORIES.map((c) => {
            const count = items.filter((i) => i.category === c).length;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`chip text-[11px] ${catFilter === c ? 'chip-active' : ''}`}
              >
                {getMoodboardCategoryLabel(c, tr)}{count > 0 ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>
      </div>

      {/* Inspiration Grid */}
      {filtered.length === 0 ? (
        <div className="app-card p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] flex items-center justify-center mx-auto">
            <Sparkles className="w-6 h-6" style={{ color: 'var(--color-accent)' }} />
          </div>
          <h4 className="font-bold text-sm text-zinc-100">{t('moodboard.emptyTitle')}</h4>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">{t('moodboard.emptyDesc')}</p>
          <button type="button" onClick={() => setShowModal(true)} className="btn-primary text-xs">
            <Plus className="w-3.5 h-3.5" />
            <span>{t('moodboard.addBtn')}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {filtered.map((item) => (
            <div key={item.id} className="app-card overflow-hidden flex flex-col group">
              <div
                className="relative aspect-[4/5] bg-black/40 overflow-hidden cursor-pointer"
                onClick={() => openLightbox(getMediaUrl(item.image_url))}
              >
                <img
                  src={getMediaUrl(item.image_url)}
                  alt={item.title}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute top-2 left-2 flex items-center gap-1">
                  <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-md text-white border border-white/15">
                    {item.event_phase === 'lamaran' ? t('seserahan.phaseLamaran') : t('seserahan.phaseWedding')}
                  </span>
                </div>
                {item.palette_hex && (
                  <div
                    className="absolute bottom-2 left-2 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[10px] text-white font-mono"
                    title={item.palette_hex}
                  >
                    <span className="w-3 h-3 rounded-full border border-white/40 shrink-0" style={{ backgroundColor: item.palette_hex }} />
                    <span>{item.palette_hex}</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(item);
                  }}
                  className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 hover:bg-rose-500/80 text-white flex items-center justify-center opacity-90 transition-colors"
                  aria-label={t('common.delete')}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-semibold" style={{ color: 'var(--color-accent)' }}>
                    {getMoodboardCategoryLabel(item.category, tr)}
                  </span>
                  <h4 className="font-bold text-xs text-white line-clamp-2 mt-0.5">{item.title}</h4>
                  {item.notes && (
                    <p className="text-[11px] text-zinc-400 line-clamp-2 mt-1">{item.notes}</p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload Inspiration Modal (Portaled above nav) */}
      {showModal && createPortal(
        <div className="modal-overlay" onClick={resetModal}>
          <div className="modal-sheet space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">{t('moodboard.addBtn')}</h3>
              <button
                type="button"
                onClick={resetModal}
                className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3">
              {/* Photo Picker */}
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                {previewUrl ? (
                  <div className="relative rounded-2xl overflow-hidden bg-black/40 border border-white/10 max-h-56 flex items-center justify-center">
                    <img src={previewUrl} alt={tr('Preview', 'Pratinjau')} className="max-h-56 object-contain" />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="absolute bottom-2 right-2 px-3 py-1.5 rounded-xl bg-black/75 text-white text-xs font-semibold border border-white/20"
                    >
                      {t('moodboard.changePhoto')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="w-full py-8 rounded-2xl border-2 border-dashed border-white/15 hover:border-white/30 bg-white/[0.02] flex flex-col items-center justify-center gap-2 text-zinc-400 hover:text-white transition-colors"
                  >
                    <Upload className="w-6 h-6" style={{ color: 'var(--color-accent)' }} />
                    <span className="text-xs font-semibold">{t('moodboard.pickPhoto')}</span>
                  </button>
                )}
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">{t('moodboard.itemTitle')}</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={t('moodboard.titlePlaceholder')}
                  className="input-field text-sm"
                  maxLength={120}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Event Phase', 'Tahap Acara')}
                  </label>
                  <select
                    value={form.event_phase}
                    onChange={(e) => setForm({ ...form, event_phase: e.target.value })}
                    className="input-field text-xs"
                  >
                    <option value="lamaran">{t('seserahan.phaseLamaran')}</option>
                    <option value="wedding">{t('seserahan.phaseWedding')}</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">{t('budget.category')}</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="input-field text-xs"
                  >
                    {MOODBOARD_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{getMoodboardCategoryLabel(c, tr)}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Optional Color Swatch */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.usePalette}
                    onChange={(e) => setForm({ ...form, usePalette: e.target.checked })}
                    className="rounded accent-pink-400"
                  />
                  <span>{t('moodboard.attachColor')}</span>
                </label>
                {form.usePalette && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {QUICK_PALETTES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setForm({ ...form, palette_hex: hex })}
                        className={`w-7 h-7 rounded-full border-2 transition-transform ${
                          form.palette_hex === hex ? 'border-white scale-110' : 'border-white/20'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={form.palette_hex}
                      onChange={(e) => setForm({ ...form, palette_hex: e.target.value })}
                      className="w-8 h-7 rounded cursor-pointer bg-transparent border-0"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {t('common.notes')} ({t('common.optional')})
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder={t('moodboard.notesPlaceholder')}
                  className="input-field text-xs resize-none"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button type="button" onClick={resetModal} className="btn-secondary flex-1 text-xs">
                  {t('common.cancel')}
                </button>
                <button type="submit" disabled={saving || !selectedFile} className="btn-primary flex-1 text-xs disabled:opacity-50">
                  <Check className="w-3.5 h-3.5" />
                  <span>{saving ? t('common.saving') : t('common.save')}</span>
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
