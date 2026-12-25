import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus, Pencil, Trash2, X, Check, Clock, MapPin, User,
  Sparkles, Share2, Printer, CalendarClock
} from 'lucide-react';
import { apiPost, apiPut, apiDelete } from '../hooks/useApi';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';

function computeDurationLabel(start, end, lang) {
  if (!start || !end) return '';
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN)) return '';
  const diff = (eh * 60 + em) - (sh * 60 + sm);
  if (diff <= 0) return '';
  if (diff >= 60) {
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    if (lang === 'id') {
      return m > 0 ? `${h} jam ${m} mnt` : `${h} jam`;
    }
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return lang === 'id' ? `${diff} mnt` : `${diff}m`;
}

export default function WeddingRundownTab({ items = [], weddingTitle = '', onRefresh }) {
  const { toast, confirm } = useUi();
  const { lang, t, tr } = useLanguage();
  const effectiveTitle = weddingTitle || tr('Our Wedding', 'Pernikahan Kami');
  const defaultPic = tr('Coordinator / Family', 'WO / Keluarga');

  const [activePhase, setActivePhase] = useState('lamaran'); // 'lamaran' | 'akad' | 'resepsi'
  const [seeding, setSeeding] = useState(false);
  const [modal, setModal] = useState(null); // null | { mode: 'add' | 'edit', item?: object }
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    event_phase: 'lamaran',
    start_time: '09:00',
    end_time: '09:30',
    title: '',
    pic: '',
    location: '',
    notes: ''
  });

  const phaseItems = useMemo(
    () => items.filter((i) => i.event_phase === activePhase).sort((a, b) => (a.start_time || '').localeCompare(b.start_time || '')),
    [items, activePhase]
  );

  const phaseLabels = {
    lamaran: t('rundown.phaseLamaran'),
    akad: t('rundown.phaseAkad'),
    resepsi: t('rundown.phaseResepsi')
  };

  const openAdd = () => {
    const lastEnd = phaseItems.length > 0 ? (phaseItems[phaseItems.length - 1].end_time || phaseItems[phaseItems.length - 1].start_time) : '09:00';
    setForm({
      event_phase: activePhase,
      start_time: lastEnd || '09:00',
      end_time: '',
      title: '',
      pic: defaultPic,
      location: '',
      notes: ''
    });
    setModal({ mode: 'add' });
  };

  const openEdit = (item) => {
    setForm({
      event_phase: item.event_phase || 'lamaran',
      start_time: item.start_time || '09:00',
      end_time: item.end_time || '',
      title: item.title || '',
      pic: item.pic || '',
      location: item.location || '',
      notes: item.notes || ''
    });
    setModal({ mode: 'edit', item });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.start_time) return;
    setSaving(true);
    try {
      const payload = {
        event_phase: form.event_phase,
        start_time: form.start_time,
        end_time: form.end_time || '',
        title: form.title.trim(),
        pic: form.pic.trim() || defaultPic,
        location: form.location.trim(),
        notes: form.notes.trim()
      };
      if (modal?.mode === 'edit' && modal.item?.id) {
        await apiPut(`/api/wedding/rundown/${modal.item.id}`, payload);
      } else {
        await apiPost('/api/wedding/rundown', payload);
      }
      setModal(null);
      toast.success(tr('Rundown slot saved', 'Sesi acara disimpan'));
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
      message: `${item.start_time}${item.end_time ? ` - ${item.end_time}` : ''}`,
      confirmText: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/rundown/${item.id}`);
      toast.success(tr('Rundown slot deleted', 'Sesi acara dihapus'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await apiPost('/api/wedding/rundown/seed-defaults', { event_phase: activePhase });
      toast.success(
        tr('Loaded starter {phase} rundown!', 'Templat susunan {phase} berhasil dimuat!', {
          phase: phaseLabels[activePhase]
        })
      );
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSeeding(false);
    }
  };

  const handleCopyWhatsApp = async () => {
    if (phaseItems.length === 0) return;
    const lines = [
      `*${tr('RUNDOWN', 'SUSUNAN ACARA')} ${phaseLabels[activePhase].toUpperCase()} — ${effectiveTitle}*`,
      '━━━━━━━━━━━━━━━━━━━━━━',
      ...phaseItems.map((slot, idx) => {
        const timeStr = slot.end_time ? `${slot.start_time}–${slot.end_time}` : slot.start_time;
        const meta = [slot.pic && `${tr('PIC', 'PJ')}: ${slot.pic}`, slot.location && `@ ${slot.location}`].filter(Boolean).join(' · ');
        return `${idx + 1}. *${timeStr}* — ${slot.title}${meta ? `\n   _${meta}_` : ''}${slot.notes ? `\n   ${tr('Note', 'Catatan')}: ${slot.notes}` : ''}`;
      }),
      '━━━━━━━━━━━━━━━━━━━━━━',
      `_${tr('Generated from Our Space', 'Dibuat dari Our Space')}_`
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast.success(t('rundown.copiedWa'));
    } catch {
      toast.error(tr('Could not copy to clipboard', 'Gagal menyalin ke papan klip'));
    }
  };

  const handlePrintPdf = () => {
    if (phaseItems.length === 0) return;
    const rowsHtml = phaseItems
      .map(
        (slot) => `
      <tr>
        <td style="padding:8px 10px;border:1px solid #ddd;white-space:nowrap;font-weight:700;">${slot.start_time}${slot.end_time ? ` – ${slot.end_time}` : ''}</td>
        <td style="padding:8px 10px;border:1px solid #ddd;"><strong>${slot.title.replace(/</g, '&lt;')}</strong>${slot.notes ? `<div style="font-size:11px;color:#555;margin-top:2px;">${slot.notes.replace(/</g, '&lt;')}</div>` : ''}</td>
        <td style="padding:8px 10px;border:1px solid #ddd;">${(slot.pic || '').replace(/</g, '&lt;')}</td>
        <td style="padding:8px 10px;border:1px solid #ddd;">${(slot.location || '').replace(/</g, '&lt;')}</td>
      </tr>`
      )
      .join('');

    const win = window.open('', '_blank', 'width=840,height=700');
    if (!win) {
      toast.error(tr('Please allow popups to print/save PDF', 'Izinkan jendela sembul (popup) untuk mencetak/simpan PDF'));
      return;
    }
    const headingWord = tr('Rundown', 'Susunan Acara');
    win.document.write(`<!DOCTYPE html><html><head><title>${headingWord} ${phaseLabels[activePhase]}</title>
      <style>body{font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;padding:28px;color:#111}h1{margin:0 0 4px}p{margin:0 0 18px;color:#555;font-size:13px}table{width:100%;border-collapse:collapse;font-size:13px}th{background:#f3f4f6;text-align:left;padding:9px 10px;border:1px solid #ddd}</style>
      </head><body><h1>${headingWord} ${phaseLabels[activePhase]} — ${effectiveTitle.replace(/</g, '&lt;')}</h1>
      <p>${tr('Printed from Our Space', 'Dicetak dari Our Space')}</p>
      <table><thead><tr><th>${tr('Time', 'Waktu')}</th><th>${tr('Activity & Notes', 'Agenda & Catatan')}</th><th>${tr('PIC', 'Penanggung Jawab')}</th><th>${tr('Location', 'Lokasi')}</th></tr></thead><tbody>${rowsHtml}</tbody></table>
      <script>window.onload=function(){window.print();}</script></body></html>`);
    win.document.close();
  };

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <div className="app-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2.5 pb-3 border-b border-white/[0.07]">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <CalendarClock className="w-4 h-4 shrink-0" style={{ color: 'var(--color-accent)' }} />
              <span>{t('rundown.title')}</span>
            </h3>
            <p className="text-[11px] text-zinc-500 mt-0.5">{t('rundown.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {phaseItems.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleCopyWhatsApp}
                  className="btn-secondary text-xs py-2 px-3"
                  title={t('rundown.shareWa')}
                >
                  <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">{t('rundown.shareWa')}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="btn-secondary text-xs py-2 px-3"
                  title={t('rundown.printPdf')}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">PDF</span>
                </button>
              </>
            )}
            <button type="button" onClick={openAdd} className="btn-primary text-xs py-2 px-3.5">
              <Plus className="w-3.5 h-3.5" />
              <span>{t('rundown.addSlot')}</span>
            </button>
          </div>
        </div>

        {/* Phase Switcher: Lamaran | Akad | Resepsi */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-black/35 border border-white/[0.08]">
          {(['lamaran', 'akad', 'resepsi']).map((ph) => {
            const active = activePhase === ph;
            const cnt = items.filter((i) => i.event_phase === ph).length;
            return (
              <button
                key={ph}
                type="button"
                onClick={() => setActivePhase(ph)}
                className={`py-2 px-2 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                  active ? 'text-[#0b0a0e] shadow-sm' : 'text-zinc-400 hover:text-white'
                }`}
                style={active ? { background: 'var(--color-accent)' } : undefined}
              >
                <span className="truncate">{phaseLabels[ph]}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full tabular-nums ${
                    active ? 'bg-black/20 text-[#0b0a0e]' : 'bg-white/10 text-zinc-300'
                  }`}
                >
                  {cnt}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Timeline Content */}
      {phaseItems.length === 0 ? (
        <div className="app-card p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] flex items-center justify-center mx-auto">
            <Clock className="w-6 h-6" style={{ color: 'var(--color-accent)' }} />
          </div>
          <h4 className="font-bold text-sm text-zinc-100">
            {t('rundown.emptyTitle', { phase: phaseLabels[activePhase] })}
          </h4>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">{t('rundown.emptyDesc')}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button type="button" onClick={handleSeed} disabled={seeding} className="btn-primary text-xs">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{seeding ? t('common.loading') : t('rundown.loadStarter', { phase: phaseLabels[activePhase] })}</span>
            </button>
            <button type="button" onClick={openAdd} className="btn-secondary text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>{t('rundown.addSlot')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="app-card p-4 sm:p-5">
          <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-[2px] before:bg-white/10">
            {phaseItems.map((slot) => {
              const dur = computeDurationLabel(slot.start_time, slot.end_time, lang);
              return (
                <div key={slot.id} className="relative">
                  {/* Timeline Dot */}
                  <span
                    className="absolute -left-[19px] top-2 w-3 h-3 rounded-full border-2 border-[#141219]"
                    style={{ background: 'var(--color-accent)' }}
                  />

                  <div className="app-card-elevated p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="text-xs font-extrabold tabular-nums px-2 py-0.5 rounded-lg bg-white/[0.08]"
                            style={{ color: 'var(--color-accent)' }}
                          >
                            {slot.start_time}{slot.end_time ? ` – ${slot.end_time}` : ''}
                          </span>
                          {dur && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/[0.05] text-zinc-400 tabular-nums">
                              {dur}
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold text-sm text-white break-words">{slot.title}</h4>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEdit(slot)}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-white/10"
                          aria-label={t('common.edit')}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(slot)}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                          aria-label={t('common.delete')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                      {slot.pic && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.05] text-zinc-300">
                          <User className="w-3 h-3 text-zinc-500" />
                          {slot.pic}
                        </span>
                      )}
                      {slot.location && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.05] text-zinc-300">
                          <MapPin className="w-3 h-3 text-zinc-500" />
                          {slot.location}
                        </span>
                      )}
                    </div>

                    {slot.notes && (
                      <p className="text-[11px] text-zinc-400 pt-1 border-t border-white/[0.05] break-words">
                        {slot.notes}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add / Edit Rundown Slot Modal (Portaled above nav) */}
      {modal && createPortal(
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">
                {modal.mode === 'edit' ? t('rundown.editSlot') : t('rundown.addSlot')}
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {tr('Event Phase', 'Tahap Acara')}
                </label>
                <select
                  value={form.event_phase}
                  onChange={(e) => setForm({ ...form, event_phase: e.target.value })}
                  className="input-field text-xs"
                >
                  <option value="lamaran">{phaseLabels.lamaran}</option>
                  <option value="akad">{phaseLabels.akad}</option>
                  <option value="resepsi">{phaseLabels.resepsi}</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">{t('rundown.startTime')}</label>
                  <input
                    type="time"
                    value={form.start_time}
                    onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                    className="input-field text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {t('rundown.endTime')} ({t('common.optional')})
                  </label>
                  <input
                    type="time"
                    value={form.end_time}
                    onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                    className="input-field text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">{t('rundown.activity')}</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={t('rundown.activityPlaceholder')}
                  className="input-field text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('PIC / Role', 'Penanggung Jawab / Peran')}
                  </label>
                  <input
                    type="text"
                    value={form.pic}
                    onChange={(e) => setForm({ ...form, pic: e.target.value })}
                    placeholder={tr('e.g. MC, Coordinator, Family', 'cth. MC, WO, Keluarga')}
                    className="input-field text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">{t('rundown.location')}</label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder={tr('e.g. Main Hall / Stage', 'cth. Ruang Utama / Pelaminan')}
                    className="input-field text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {t('common.notes')} ({t('common.optional')})
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder={t('rundown.notesPlaceholder')}
                  className="input-field text-xs resize-none"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button type="button" onClick={() => setModal(null)} className="btn-secondary flex-1 text-xs">
                  {t('common.cancel')}
                </button>
                <button type="submit" disabled={saving} className="btn-primary flex-1 text-xs disabled:opacity-50">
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
