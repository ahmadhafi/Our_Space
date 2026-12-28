import { useState } from 'react';
import { createPortal } from 'react-dom';
import useSWR from 'swr';
import { Mail, Lock, Unlock, Plus, ChevronDown, Trash2, X, Sparkles, Calendar } from 'lucide-react';
import { apiGet, apiPost, apiDelete } from '../hooks/useApi';
import { useLanguage } from '../i18n';
import { useUi } from './UiProvider';

function addDaysIso(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

export default function TimeCapsuleSection({ weddingDate, engagementDate, onCelebrate }) {
  const { tr, locale } = useLanguage();
  const { toast, confirm } = useUi();

  const { data, mutate } = useSWR('/api/wedding/capsules', apiGet);
  const capsules = data?.capsules || [];
  const summary = data?.summary || { total: 0, locked: 0, unlocked: 0 };

  const [expanded, setExpanded] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [reading, setReading] = useState(null);
  const [saving, setSaving] = useState(false);
  const [openingId, setOpeningId] = useState(null);
  const [form, setForm] = useState({
    title: '',
    unlock_date: addDaysIso(30),
    content: ''
  });

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.content.trim() || !form.unlock_date || saving) return;
    setSaving(true);
    try {
      await apiPost('/api/wedding/capsules', {
        title: form.title.trim(),
        content: form.content.trim(),
        unlock_date: form.unlock_date
      });
      toast.success(
        tr(
          'Time capsule sealed! It will stay locked until {date}.',
          'Kapsul waktu disegel! Surat terkunci aman sampai {date}.',
          { date: form.unlock_date }
        )
      );
      setForm({ title: '', unlock_date: addDaysIso(30), content: '' });
      setComposeOpen(false);
      setExpanded(true);
      if (onCelebrate) onCelebrate();
      await mutate();
    } catch (err) {
      toast.error(err.message || tr('Could not seal capsule', 'Gagal menyimpan kapsul'));
    } finally {
      setSaving(false);
    }
  };

  const handleOpenLetter = async (cap) => {
    if (cap.is_locked) {
      toast.info(
        tr(
          'Sealed until {date} ({days} day(s) left)',
          'Terkunci sampai {date} ({days} hari lagi)',
          { date: cap.unlock_date, days: cap.days_remaining }
        )
      );
      return;
    }
    setOpeningId(cap.id);
    try {
      const res = await apiPost(`/api/wedding/capsules/${cap.id}/open`, {});
      const full = { ...cap, ...(res.capsule || {}) };
      setReading(full);
      if (!cap.opened_at && onCelebrate) onCelebrate();
      await mutate();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setOpeningId(null);
    }
  };

  const handleDelete = async (cap) => {
    const ok = await confirm({
      title: tr('Move "{title}" to Trash?', 'Pindahkan "{title}" ke Sampah?', { title: cap.title }),
      message: tr('Recoverable for 7 days in Profile → Data & Reports.', 'Dapat dipulihkan selama 7 hari di Profil → Data & Laporan.'),
      confirmText: tr('Delete', 'Hapus'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/capsules/${cap.id}`);
      toast.success(tr('Moved to Trash', 'Dipindahkan ke Sampah'));
      await mutate();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const formatDate = (iso) => {
    if (!iso) return '';
    try {
      return new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return iso;
    }
  };

  return (
    <div className="app-card overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.02] transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'var(--color-accent-light)', color: 'var(--color-accent)' }}
          >
            <Mail className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">
              {tr('Time Capsule Letters', 'Kapsul Waktu (Surat Masa Depan)')}
            </h3>
            <p className="text-[11px] text-zinc-400 truncate">
              {summary.total === 0
                ? tr('Write sealed letters to open on your wedding or anniversary', 'Tulis surat rahasia untuk dibuka di hari akad atau anniversary')
                : tr('{locked} sealed · {unlocked} ready to read', '{locked} tersegel · {unlocked} siap dibuka', {
                    locked: summary.locked,
                    unlocked: summary.unlocked
                  })}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {summary.unlocked > 0 && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300 border border-pink-400/30 font-semibold">
              {summary.unlocked} {tr('Open', 'Buka')}
            </span>
          )}
          <ChevronDown className={`w-4 h-4 text-zinc-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-1 border-t border-white/[0.06] space-y-3 animate-fade-in">
          <div className="flex items-center justify-between gap-2 pt-2">
            <p className="text-[11px] text-zinc-400">
              {tr('Sealed server-side — cannot be peeked early.', 'Terkunci di server — tidak bisa diintip sebelum tanggalnya.')}
            </p>
            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="btn-primary text-[11px] py-1.5 px-3 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tr('Write Letter', 'Tulis Surat')}</span>
            </button>
          </div>

          {capsules.length === 0 ? (
            <div className="p-5 rounded-2xl bg-white/[0.02] border border-dashed border-white/10 text-center space-y-2">
              <p className="text-xs text-zinc-400">
                {tr(
                  'Leave a heartfelt note for your partner to open on your wedding morning or 1st anniversary.',
                  'Tinggalkan surat menyentuh untuk pasanganmu yang baru bisa dibuka saat pagi akad atau anniversary ke-1.'
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {capsules.map((cap) => (
                <div
                  key={cap.id}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
                    cap.is_locked
                      ? 'bg-white/[0.02] border-white/[0.07]'
                      : 'bg-pink-500/[0.07] border-pink-400/30'
                  }`}
                >
                  <button
                    type="button"
                    disabled={openingId === cap.id}
                    onClick={() => handleOpenLetter(cap)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        cap.is_locked
                          ? 'bg-white/[0.06] text-zinc-400'
                          : 'bg-pink-500/20 text-pink-300'
                      }`}
                    >
                      {cap.is_locked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{cap.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {tr('From {author}', 'Dari {author}', { author: cap.author_name || '?' })} ·{' '}
                        {cap.is_locked
                          ? tr('Opens {date} ({days}d)', 'Terbuka {date} ({days} hari lagi)', {
                              date: formatDate(cap.unlock_date),
                              days: cap.days_remaining
                            })
                          : tr('Unlocked · Tap to read', 'Terbuka · Ketuk untuk baca')}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!cap.is_locked && (
                      <button
                        type="button"
                        disabled={openingId === cap.id}
                        onClick={() => handleOpenLetter(cap)}
                        className="px-2.5 py-1 rounded-lg bg-pink-500/20 hover:bg-pink-500/30 text-pink-200 text-[11px] font-semibold"
                      >
                        {openingId === cap.id ? '…' : tr('Open', 'Buka')}
                      </button>
                    )}
                    {cap.is_author && (
                      <button
                        type="button"
                        onClick={() => handleDelete(cap)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                        aria-label={tr('Delete capsule', 'Hapus kapsul')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Compose Time Capsule Modal */}
      {composeOpen &&
        createPortal(
          <div className="modal-overlay" onClick={() => setComposeOpen(false)}>
            <div className="modal-sheet space-y-4 max-h-[88vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between pb-2.5 border-b border-white/[0.08]">
                <h3 className="font-bold text-base text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4" style={{ color: 'var(--color-accent)' }} />
                  {tr('Seal a Time Capsule Letter', 'Segel Surat Kapsul Waktu')}
                </h3>
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreate} className="space-y-3.5">
                <div>
                  <label className="text-xs font-medium text-zinc-400 block mb-1">
                    {tr('Letter Title', 'Judul Surat')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder={tr('e.g. Open on our Wedding Morning', 'cth. Buka di Pagi Hari Akad Kita')}
                    className="input-field text-sm"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-zinc-400 block mb-1">
                    {tr('Unlock Date', 'Tanggal Bisa Dibuka')}
                  </label>
                  <input
                    type="date"
                    required
                    value={form.unlock_date}
                    onChange={(e) => setForm((p) => ({ ...p, unlock_date: e.target.value }))}
                    className="input-field text-xs"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {engagementDate && (
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, unlock_date: engagementDate }))}
                        className="text-[10px] px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300"
                      >
                        {tr('Engagement Day', 'Hari Lamaran')}
                      </button>
                    )}
                    {weddingDate && (
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, unlock_date: weddingDate }))}
                        className="text-[10px] px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300"
                      >
                        {tr('Wedding Day', 'Hari Akad')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, unlock_date: addDaysIso(30) }))}
                      className="text-[10px] px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300"
                    >
                      +30 {tr('days', 'hari')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, unlock_date: addDaysIso(365) }))}
                      className="text-[10px] px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300"
                    >
                      +1 {tr('year', 'tahun')}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-zinc-400 block mb-1">
                    {tr('Your Secret Message', 'Isi Surat Rahasia')}
                  </label>
                  <textarea
                    required
                    rows={5}
                    maxLength={5000}
                    value={form.content}
                    onChange={(e) => setForm((p) => ({ ...p, content: e.target.value }))}
                    placeholder={tr(
                      'Write from the heart… this stays locked until the unlock date.',
                      'Tulis dari hati… surat ini terkunci aman sampai tanggal pembukaan.'
                    )}
                    className="input-field text-sm resize-y"
                  />
                </div>

                <div className="flex gap-2.5 pt-1">
                  <button type="button" onClick={() => setComposeOpen(false)} className="btn-secondary flex-1 text-xs">
                    {tr('Cancel', 'Batal')}
                  </button>
                  <button type="submit" disabled={saving} className="btn-primary flex-1 text-xs disabled:opacity-50">
                    {saving ? tr('Sealing…', 'Menyegel…') : tr('Seal Capsule', 'Segel Surat')}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Unlocked Letter Reader Modal */}
      {reading &&
        createPortal(
          <div className="modal-overlay" onClick={() => setReading(null)}>
            <div
              className="modal-sheet space-y-4 max-h-[86vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.08]">
                <div className="min-w-0">
                  <span className="badge text-[10px] mb-1.5 inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {formatDate(reading.unlock_date)}
                  </span>
                  <h3 className="font-bold text-lg text-white leading-snug">{reading.title}</h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {tr('Written by {author}', 'Ditulis oleh {author}', { author: reading.author_name || '?' })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReading(null)}
                  className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div
                className="p-4 sm:p-5 rounded-2xl border whitespace-pre-wrap text-sm text-zinc-100 leading-relaxed"
                style={{
                  background: 'linear-gradient(145deg, var(--color-accent-light), rgba(20,18,25,0.9))',
                  borderColor: 'var(--color-accent-border)'
                }}
              >
                {reading.content}
              </div>

              <button type="button" onClick={() => setReading(null)} className="btn-primary w-full text-xs">
                {tr('Close Letter', 'Tutup Surat')}
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
