import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import useSWR, { useSWRConfig } from 'swr';
import { Sparkles, X, Trash2, CalendarDays } from 'lucide-react';
import { apiGet, apiPut } from '../hooks/useApi';
import { useLanguage } from '../i18n';
import { useUi } from './UiProvider';
import { getMediaUrl } from '../utils/media';

export const PRESET_MOODS = [
  { emoji: '🥰', en: 'In love', id: 'Lagi kangen' },
  { emoji: '😊', en: 'Happy', id: 'Senang' },
  { emoji: '🥹', en: 'Touched', id: 'Terharu' },
  { emoji: '😴', en: 'Sleepy', id: 'Ngantuk' },
  { emoji: '💼', en: 'Busy working', id: 'Sibuk kerja' },
  { emoji: '🍜', en: 'Hungry', id: 'Lapar' },
  { emoji: '🤍', en: 'Peaceful', id: 'Tenang' },
  { emoji: '🔥', en: 'Energized', id: 'Semangat' },
  { emoji: '🌧️', en: 'Need a hug', id: 'Butuh peluk' },
  { emoji: '✨', en: 'Excited', id: 'Antusias' }
];

export default function CoupleMoodBar() {
  const { tr } = useLanguage();
  const { toast } = useUi();
  const { mutate: globalMutate } = useSWRConfig();
  const { data, mutate } = useSWR('/api/profile/mood', apiGet, {
    refreshInterval: 30000,
    revalidateOnFocus: true
  });

  const moods = data?.moods || [];
  const myMood = moods.find((m) => m.is_me);

  const [open, setOpen] = useState(false);
  const [emoji, setEmoji] = useState('🥰');
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  const openEditor = () => {
    setEmoji(myMood?.mood_emoji || '🥰');
    setText(myMood?.mood_text || '');
    setOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!emoji || saving) return;
    setSaving(true);
    try {
      await apiPut('/api/profile/mood', { mood_emoji: emoji, mood_text: text.trim() });
      await Promise.all([
        mutate(),
        globalMutate('/api/profile/mood/history')
      ]);
      setOpen(false);
      toast.success(tr('Mood updated & synced to Calendar!', 'Mood diperbarui & tercatat di Kalender!'));
    } catch (err) {
      toast.error(err.message || tr('Could not update mood', 'Gagal memperbarui mood'));
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    try {
      await apiPut('/api/profile/mood', { mood_emoji: null, mood_text: '' });
      await Promise.all([
        mutate(),
        globalMutate('/api/profile/mood/history')
      ]);
      setOpen(false);
      toast.info(tr('Mood cleared', 'Mood dihapus'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (moods.length === 0) return null;

  return (
    <>
      <div className="mb-3 flex items-center gap-2 overflow-x-auto scrollbar-hide py-0.5">
        {moods.map((m) => {
          const hasMood = Boolean(m.mood_emoji);
          const inner = (
            <>
              <div className="relative shrink-0">
                {m.avatar ? (
                  <img
                    src={getMediaUrl(m.avatar)}
                    alt=""
                    className="w-7 h-7 rounded-full object-cover border border-white/15"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-zinc-800 border border-white/15 flex items-center justify-center text-[11px] font-bold text-zinc-200">
                    {(m.initial || m.display_name || '?').charAt(0).toUpperCase()}
                  </div>
                )}
                {hasMood && (
                  <span className="absolute -bottom-1 -right-1 text-xs leading-none drop-shadow">
                    {m.mood_emoji}
                  </span>
                )}
              </div>
              <div className="min-w-0 text-left">
                <p className="text-[11px] font-semibold text-zinc-200 leading-tight truncate max-w-[120px]">
                  {m.is_me ? tr('You', 'Kamu') : m.display_name}
                  {hasMood && !m.mood_text ? ` · ${m.mood_emoji}` : ''}
                </p>
                <p className="text-[10px] text-zinc-400 leading-tight truncate max-w-[130px]">
                  {hasMood
                    ? m.mood_text || tr('Updated today', 'Aktif hari ini')
                    : m.is_me
                    ? tr('+ Set today’s mood', '+ Pasang mood hari ini')
                    : tr('No mood yet', 'Belum pasang mood')}
                </p>
              </div>
            </>
          );

          if (m.is_me) {
            return (
              <button
                key={m.id}
                type="button"
                onClick={openEditor}
                className="flex items-center gap-2.5 px-3 py-1.5 rounded-2xl bg-[#16151c] hover:bg-white/[0.08] border border-white/[0.09] transition-colors shrink-0 active:scale-[0.98]"
              >
                {inner}
              </button>
            );
          }

          return (
            <Link
              key={m.id}
              to="/wedding?tab=calendar&sub=calendar"
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-2xl bg-[#141319] hover:bg-white/[0.07] border border-white/[0.07] transition-colors shrink-0 active:scale-[0.98]"
              title={tr('View couple mood history in Calendar', 'Lihat riwayat mood di Kalender')}
            >
              {inner}
            </Link>
          );
        })}

        {/* Direct 1-tap shortcut to Shared Mood Calendar */}
        <Link
          to="/wedding?tab=calendar&sub=calendar"
          className="ml-auto flex items-center gap-1.5 px-2.5 py-2 rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-300 hover:text-white transition-colors shrink-0 active:scale-95"
          title={tr('Open Mood Calendar', 'Buka Kalender Mood')}
          aria-label={tr('Open Mood Calendar', 'Buka Kalender Mood')}
        >
          <CalendarDays className="w-4 h-4" style={{ color: 'var(--color-accent)' }} />
          <span className="text-[11px] font-semibold hidden sm:inline">{tr('Calendar', 'Kalender')}</span>
        </Link>
      </div>

      {open &&
        createPortal(
          <div className="modal-overlay" onClick={() => setOpen(false)}>
            <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between pb-2.5 border-b border-white/[0.08]">
                <h3 className="font-bold text-base text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4" style={{ color: 'var(--color-accent)' }} />
                  {tr('How are you feeling today?', 'Bagaimana perasaanmu hari ini?')}
                </h3>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSave} className="space-y-3.5">
                <div className="grid grid-cols-5 gap-2">
                  {PRESET_MOODS.map((item) => {
                    const active = emoji === item.emoji;
                    return (
                      <button
                        key={item.emoji}
                        type="button"
                        onClick={() => {
                          setEmoji(item.emoji);
                          if (!text.trim()) setText(tr(item.en, item.id));
                        }}
                        className={`flex flex-col items-center gap-1 py-2 px-1 rounded-2xl border transition-all active:scale-95 ${
                          active
                            ? 'bg-white/15 border-pink-400/60 scale-[1.03]'
                            : 'bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="text-2xl leading-none">{item.emoji}</span>
                        <span className="text-[10px] text-zinc-300 truncate max-w-full">
                          {tr(item.en, item.id)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label className="text-xs font-medium text-zinc-400 block mb-1">
                    {tr('Short note (resets daily & saved to Calendar)', 'Catatan singkat (reset otomatis tiap hari & tercatat di Kalender)')}
                  </label>
                  <input
                    type="text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    maxLength={80}
                    placeholder={tr('e.g. Missing you while working...', 'cth. Lagi kangen sambil kerja...')}
                    className="input-field text-sm"
                  />
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <Link
                    to="/wedding?tab=calendar&sub=calendar"
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold hover:underline"
                    style={{ color: 'var(--color-accent)' }}
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>{tr('View mood track in Calendar →', 'Lihat riwayat mood di Kalender →')}</span>
                  </Link>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  {myMood?.mood_emoji && (
                    <button
                      type="button"
                      onClick={handleClear}
                      disabled={saving}
                      className="btn-secondary text-xs text-rose-300 border-rose-500/30 px-3"
                      title={tr('Clear mood', 'Hapus mood')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button type="button" onClick={() => setOpen(false)} className="btn-secondary flex-1 text-xs">
                    {tr('Cancel', 'Batal')}
                  </button>
                  <button type="submit" disabled={saving} className="btn-primary flex-1 text-xs disabled:opacity-50">
                    {saving ? tr('Saving…', 'Menyimpan…') : tr('Share Mood', 'Pasang Mood')}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
