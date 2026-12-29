import { useMemo, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import useSWR, { useSWRConfig } from 'swr';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Calendar as CalIcon,
  Download,
  CheckSquare,
  Store,
  FileText,
  Heart,
  Plus,
  Pin,
  Pencil,
  Trash2,
  ShieldAlert,
  Sparkles,
  Handshake,
  MessageSquareHeart,
  Star,
  X,
  Paperclip,
  Upload
} from 'lucide-react';
import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from '../hooks/useApi';
import { getMediaUrl } from '../utils/media';
import { useLanguage } from '../i18n';
import { useUi } from './UiProvider';
import TimeCapsuleSection from './TimeCapsuleSection';
import { PRESET_MOODS } from './CoupleMoodBar';

const WEDDING_TYPE_META = {
  milestone: { dot: 'bg-pink-400', badge: 'bg-pink-500/15 text-pink-300 border-pink-400/25', Icon: Heart },
  task: { dot: 'bg-sky-400', badge: 'bg-sky-500/15 text-sky-300 border-sky-400/25', Icon: CheckSquare },
  vendor: { dot: 'bg-amber-400', badge: 'bg-amber-500/15 text-amber-300 border-amber-400/25', Icon: Store },
  meeting: { dot: 'bg-purple-400', badge: 'bg-purple-500/15 text-purple-300 border-purple-400/25', Icon: FileText }
};

const COUPLE_CATEGORIES = [
  {
    key: 'moment',
    dot: 'bg-emerald-400',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
    Icon: Star
  },
  {
    key: 'reminder',
    dot: 'bg-rose-400',
    badge: 'bg-rose-500/15 text-rose-200 border-rose-400/30',
    Icon: ShieldAlert
  },
  {
    key: 'reflection',
    dot: 'bg-indigo-400',
    badge: 'bg-indigo-500/15 text-indigo-200 border-indigo-400/25',
    Icon: MessageSquareHeart
  },
  {
    key: 'appreciation',
    dot: 'bg-amber-300',
    badge: 'bg-amber-500/15 text-amber-200 border-amber-400/25',
    Icon: Sparkles
  },
  {
    key: 'promise',
    dot: 'bg-teal-400',
    badge: 'bg-teal-500/15 text-teal-200 border-teal-400/25',
    Icon: Handshake
  }
];

function getCoupleCatMeta(key, tr) {
  const labels = {
    moment: tr('Important Moment', 'Momen Penting'),
    reminder: tr('Cooldown Reminder', 'Pengingat Saat Berantem'),
    reflection: tr('Reflection & Solution', 'Refleksi & Solusi'),
    appreciation: tr('Appreciation', 'Apresiasi / Hal Manis'),
    promise: tr('Promise & Goal', 'Janji & Target')
  };
  const found = COUPLE_CATEGORIES.find((c) => c.key === key) || COUPLE_CATEGORIES[0];
  return { ...found, label: labels[found.key] };
}

function getWibTodayIso() {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().split('T')[0];
}

function getInitialStyle(initial) {
  if (initial === 'H') {
    return {
      pill: 'bg-sky-500/20 text-sky-300 border-sky-400/30',
      avatar: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
      card: 'bg-sky-500/[0.08] border-sky-400/20'
    };
  }
  return {
    pill: 'bg-pink-500/20 text-pink-300 border-pink-400/30',
    avatar: 'bg-pink-500/20 text-pink-200 border-pink-400/40',
    card: 'bg-pink-500/[0.08] border-pink-400/20'
  };
}

export default function WeddingCalendarTab({
  overview,
  tasks = [],
  vendors = [],
  notes = [],
  coupleEvents = [],
  onRefresh
}) {
  const { tr, locale } = useLanguage();
  const { toast, confirm, openLightbox } = useUi();
  const { mutate: globalMutate } = useSWRConfig();

  const todayIso = getWibTodayIso();
  const [cursor, setCursor] = useState(() => {
    const [y, m] = todayIso.split('-').map(Number);
    return new Date(y, m - 1, 1);
  });
  const [selectedDay, setSelectedDay] = useState(todayIso);
  const [scope, setScope] = useState('all'); // 'all' | 'couple' | 'wedding'
  const [calmOpen, setCalmOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const { data: moodHistoryData, mutate: mutateMoodHistory } = useSWR('/api/profile/mood/history', apiGet, {
    revalidateOnMount: true,
    revalidateOnFocus: true,
    refreshInterval: 30000
  });
  const moodPeople = moodHistoryData?.people || [];
  const moodsByDate = useMemo(() => {
    const map = {};
    for (const log of moodHistoryData?.logs || []) {
      if (!log.mood_date) continue;
      if (!map[log.mood_date]) map[log.mood_date] = [];
      map[log.mood_date].push(log);
    }
    // Keep H first, then L consistently
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => String(a.initial || '').localeCompare(String(b.initial || '')));
    }
    return map;
  }, [moodHistoryData]);

  // Inline Mood Editor Modal (two-way synced with Main Page CoupleMoodBar)
  const [moodModalOpen, setMoodModalOpen] = useState(false);
  const [moodEmoji, setMoodEmoji] = useState('🥰');
  const [moodText, setMoodText] = useState('');
  const [moodSaving, setMoodSaving] = useState(false);

  const openMoodEditor = (existingLog) => {
    setMoodEmoji(existingLog?.mood_emoji || '🥰');
    setMoodText(existingLog?.mood_text || '');
    setMoodModalOpen(true);
  };

  const handleSaveCalendarMood = async (e) => {
    e.preventDefault();
    if (!moodEmoji || moodSaving) return;
    setMoodSaving(true);
    try {
      await apiPut('/api/profile/mood', {
        mood_date: selectedDay,
        mood_emoji: moodEmoji,
        mood_text: moodText.trim()
      });
      await Promise.all([
        mutateMoodHistory(),
        globalMutate('/api/profile/mood')
      ]);
      setMoodModalOpen(false);
      toast.success(
        selectedDay === todayIso
          ? tr('Mood saved & synced to Home!', 'Mood disimpan & tersinkron ke Beranda!')
          : tr('Mood saved on calendar!', 'Mood tercatat di kalender!')
      );
    } catch (err) {
      toast.error(err.message || tr('Could not save mood', 'Gagal menyimpan mood'));
    } finally {
      setMoodSaving(false);
    }
  };

  const handleClearCalendarMood = async () => {
    setMoodSaving(true);
    try {
      await apiPut('/api/profile/mood', {
        mood_date: selectedDay,
        mood_emoji: null,
        mood_text: ''
      });
      await Promise.all([
        mutateMoodHistory(),
        globalMutate('/api/profile/mood')
      ]);
      setMoodModalOpen(false);
      toast.info(tr('Mood cleared', 'Mood dihapus'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setMoodSaving(false);
    }
  };

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [pendingFiles, setPendingFiles] = useState([]);
  const [uploadingForId, setUploadingForId] = useState(null);
  const modalFileRef = useRef(null);
  const [form, setForm] = useState({
    title: '',
    event_date: todayIso,
    category: 'moment',
    content: '',
    is_pinned: false
  });

  const pinnedReminders = useMemo(
    () => coupleEvents.filter((e) => e.is_pinned || e.category === 'reminder').slice(0, 8),
    [coupleEvents]
  );

  const recentAppreciations = useMemo(
    () => coupleEvents.filter((e) => e.category === 'appreciation').slice(0, 3),
    [coupleEvents]
  );

  const eventsByDate = useMemo(() => {
    const map = {};
    const push = (iso, ev) => {
      if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      if (!map[iso]) map[iso] = [];
      map[iso].push(ev);
    };

    if (scope === 'all' || scope === 'wedding') {
      const settings = overview?.settings;
      if (settings?.engagement_date) {
        push(settings.engagement_date, {
          id: 'ms-lamaran',
          source: 'wedding',
          type: 'milestone',
          title: tr('Lamaran / Engagement Day', 'Hari Lamaran / Tunangan'),
          meta: settings.title || ''
        });
      }
      if (settings?.wedding_date) {
        push(settings.wedding_date, {
          id: 'ms-wedding',
          source: 'wedding',
          type: 'milestone',
          title: tr('Wedding Day', 'Hari Pernikahan'),
          meta: settings.title || ''
        });
      }
      tasks.forEach((t) => {
        if (t.due_date) {
          push(t.due_date, {
            id: `t-${t.id}`,
            source: 'wedding',
            type: 'task',
            title: t.title,
            meta: t.is_completed ? tr('Completed', 'Selesai') : (t.category || tr('Checklist', 'Daftar Tugas'))
          });
        }
      });
      vendors.forEach((v) => {
        if (v.due_date && v.status !== 'cancelled') {
          const rem = Math.max(0, Number(v.total_price || 0) - Number(v.paid_amount || 0));
          push(v.due_date, {
            id: `v-${v.id}`,
            source: 'wedding',
            type: 'vendor',
            title: v.name,
            meta: rem > 0
              ? tr(`Due · Rp ${rem.toLocaleString('id-ID')}`, `Jatuh tempo · Rp ${rem.toLocaleString('id-ID')}`)
              : tr('Paid off', 'Lunas')
          });
        }
      });
      notes.forEach((n) => {
        if (n.meeting_date) {
          push(n.meeting_date, {
            id: `n-${n.id}`,
            source: 'wedding',
            type: 'meeting',
            title: n.topic,
            meta: n.location || tr('Meeting / MoM', 'Rapat / MoM')
          });
        }
      });
    }

    if (scope === 'all' || scope === 'couple') {
      coupleEvents.forEach((ce) => {
        push(ce.event_date, {
          id: `ce-${ce.id}`,
          source: 'couple',
          type: ce.category,
          title: ce.title,
          meta: ce.content || '',
          raw: ce
        });
      });
    }

    return map;
  }, [overview, tasks, vendors, notes, coupleEvents, scope, tr]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDayOffset = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < firstDayOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, iso, events: eventsByDate[iso] || [] });
  }

  const monthLabel = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(cursor);
  const weekdayLabels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2026, 2, 1 + i)));
  }, [locale]);

  const selectedEvents = eventsByDate[selectedDay] || [];

  const upcomingList = useMemo(() => {
    return Object.entries(eventsByDate)
      .filter(([iso]) => iso >= todayIso)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, 6)
      .flatMap(([iso, evs]) => evs.map((e) => ({ ...e, iso })));
  }, [eventsByDate, todayIso]);

  const getVisual = (ev) => {
    if (ev.source === 'couple') {
      const m = getCoupleCatMeta(ev.type, tr);
      return { dot: m.dot, badge: m.badge, Icon: m.Icon, label: m.label };
    }
    const w = WEDDING_TYPE_META[ev.type] || WEDDING_TYPE_META.task;
    return { dot: w.dot, badge: w.badge, Icon: w.Icon, label: '' };
  };

  const openAddModal = (presetCategory = 'moment', presetPinned = false) => {
    setEditing(null);
    setPendingFiles([]);
    setForm({
      title: '',
      event_date: selectedDay || todayIso,
      category: presetCategory,
      content: '',
      is_pinned: presetPinned || presetCategory === 'reminder'
    });
    setModalOpen(true);
  };

  const openEditModal = (ce) => {
    setEditing(ce);
    setPendingFiles([]);
    setForm({
      title: ce.title || '',
      event_date: ce.event_date || todayIso,
      category: ce.category || 'moment',
      content: ce.content || '',
      is_pinned: Boolean(ce.is_pinned)
    });
    setModalOpen(true);
  };

  const uploadEventAttachment = async (eventId, file) => {
    setUploadingForId(eventId);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await apiPost(`/api/wedding/couple-events/${eventId}/attachments`, fd);
      toast.success(tr('Proof uploaded!', 'Bukti berhasil diunggah!'));
      onRefresh?.();
    } catch (err) {
      toast.error(err.message || tr('Could not upload proof', 'Gagal mengunggah bukti'));
    } finally {
      setUploadingForId(null);
    }
  };

  const deleteEventAttachment = async (eventId, url) => {
    try {
      const res = await fetch(`/api/wedding/couple-events/${eventId}/attachments?url=${encodeURIComponent(url)}`, {
        method: 'DELETE',
        credentials: 'include'
      });
      if (!res.ok) throw new Error('Delete failed');
      toast.success(tr('Attachment removed', 'Lampiran dihapus'));
      onRefresh?.();
    } catch {
      toast.error(tr('Could not remove attachment', 'Gagal menghapus lampiran'));
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      let targetId = editing?.id;
      if (editing) {
        await apiPut(`/api/wedding/couple-events/${editing.id}`, form);
        toast.success(tr('Journal note updated!', 'Catatan diperbarui!'));
      } else {
        const res = await apiPost('/api/wedding/couple-events', form);
        targetId = res.event?.id;
        toast.success(tr('Added to our calendar!', 'Ditambahkan ke kalender kita!'));
      }
      if (targetId && pendingFiles.length > 0) {
        for (const f of pendingFiles) {
          const fd = new FormData();
          fd.append('file', f);
          await apiPost(`/api/wedding/couple-events/${targetId}/attachments`, fd).catch(() => {});
        }
      }
      setPendingFiles([]);
      setModalOpen(false);
      setSelectedDay(form.event_date);
      onRefresh?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handlePin = async (ce) => {
    try {
      await apiPatch(`/api/wedding/couple-events/${ce.id}/pin`, {});
      onRefresh?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (ce) => {
    const ok = await confirm({
      title: tr('Move to Trash?', 'Pindahkan ke Sampah?'),
      message: tr(
        `"${ce.title}" can still be recovered for 7 days in Profile → Trash Bin.`,
        `"${ce.title}" masih bisa dipulihkan selama 7 hari di Profil → Tempat Sampah.`
      ),
      confirmText: tr('Delete', 'Hapus'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/couple-events/${ce.id}`);
      toast.success(tr('Moved to Trash (7d recovery)', 'Dipindah ke Sampah (7 hari)'));
      onRefresh?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSeedStarters = async () => {
    setSeeding(true);
    try {
      await apiPost('/api/wedding/couple-events/seed-defaults', {});
      toast.success(tr('Starter reminders added!', 'Poin pengingat contoh ditambahkan!'));
      setCalmOpen(true);
      onRefresh?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSeeding(false);
    }
  };

  const handleExportIcs = async () => {
    setExporting(true);
    try {
      const res = await fetch('/api/wedding/calendar.ics', { credentials: 'include' });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Ours-Calendar.ics';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(tr('Calendar (.ics) downloaded!', 'Kalender (.ics) berhasil diunduh!'));
    } catch {
      toast.error(tr('Could not export calendar', 'Gagal mengekspor kalender'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact Header */}
      <div className="app-card p-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-pink-500/15 text-pink-400 flex items-center justify-center shrink-0">
            <CalIcon size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">
              {tr('Shared Calendar', 'Kalender Bersama')}
            </h3>
            <p className="text-[11px] text-zinc-400 truncate">
              {tr('Our moments, reminders & wedding dates', 'Momen kita, pengingat & jadwal nikah')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => openAddModal('moment', false)}
            className="btn-primary !py-1.5 !px-2.5 text-[11px]"
          >
            <Plus size={13} />
            <span>{tr('Add', 'Catat')}</span>
          </button>
          <button
            type="button"
            onClick={handleExportIcs}
            disabled={exporting}
            className="btn-secondary !py-1.5 !px-2 text-[11px]"
            title={tr('Export .ics', 'Ekspor .ics')}
          >
            <Download size={13} />
          </button>
        </div>
      </div>

      {/* Collapsible Calm Card: "When We Argue / Feel Upset" */}
      <div className="app-card overflow-hidden border border-rose-400/20">
        <button
          type="button"
          onClick={() => setCalmOpen((v) => !v)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert size={15} className="text-rose-300 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-rose-200 truncate">
                {tr('When We Argue · Calm Reminders', 'Saat Lagi Berantem / Kesal')}
              </p>
              <p className="text-[10px] text-zinc-400 truncate">
                {pinnedReminders.length > 0
                  ? tr(
                      `${pinnedReminders.length} agreement(s) pinned for us`,
                      `${pinnedReminders.length} pengingat yang kita sepakati`
                    )
                  : tr(
                      'Pin points to remember when emotions run high',
                      'Simpan poin penting agar tetap saling menjaga'
                    )}
              </p>
            </div>
          </div>
          <ChevronDown
            size={16}
            className={`text-zinc-400 shrink-0 transition-transform ${calmOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {calmOpen && (
          <div className="px-3.5 pb-3.5 pt-1 border-t border-white/5 space-y-2.5">
            {pinnedReminders.length === 0 ? (
              <div className="rounded-xl bg-white/[0.03] p-3 text-center space-y-2">
                <p className="text-[11px] text-zinc-400">
                  {tr(
                    'No calm reminders saved yet. Start with gentle defaults or write your own.',
                    'Belum ada poin pengingat. Muat contoh atau tulis kesepakatan kalian sendiri.'
                  )}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleSeedStarters}
                    disabled={seeding}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-[11px] font-semibold"
                  >
                    {seeding ? tr('Adding…', 'Menambahkan…') : tr('Load Starter Points', 'Muat Poin Contoh')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddModal('reminder', true)}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-zinc-200 text-[11px] font-semibold"
                  >
                    + {tr('Write Custom', 'Tulis Sendiri')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  {pinnedReminders.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-start justify-between gap-2 px-3 py-2 rounded-xl bg-rose-500/[0.08] border border-rose-400/15"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-rose-100">{r.title}</p>
                        {r.content && (
                          <p className="text-[11px] text-zinc-300 mt-0.5 leading-relaxed">{r.content}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditModal(r)}
                        className="p-1 text-zinc-400 hover:text-white shrink-0"
                        aria-label={tr('Edit', 'Ubah')}
                      >
                        <Pencil size={12} />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => openAddModal('reminder', true)}
                  className="text-[11px] text-rose-300 hover:text-rose-200 font-semibold inline-flex items-center gap-1"
                >
                  <Plus size={12} />
                  {tr('Add reminder point', 'Tambah poin pengingat')}
                </button>
              </>
            )}

            {recentAppreciations.length > 0 && (
              <div className="pt-2 border-t border-white/5 space-y-1.5">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-amber-300/90 flex items-center gap-1">
                  <Sparkles size={11} />
                  {tr('Recent Things We Appreciate', 'Hal Manis Terakhir')}
                </p>
                {recentAppreciations.map((a) => (
                  <p key={a.id} className="text-[11px] text-zinc-300 pl-2 border-l-2 border-amber-400/40">
                    <span className="font-semibold text-amber-100">{a.title}</span>
                    {a.content ? ` — ${a.content}` : ''}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3-Way Scope Filter */}
      <div className="grid grid-cols-3 bg-[#141219] p-1 rounded-xl border border-white/[0.08] gap-1">
        {[
          { id: 'all', label: tr('All', 'Semua') },
          { id: 'couple', label: tr('Us', 'Kita') },
          { id: 'wedding', label: tr('Wedding', 'Nikah') }
        ].map((item) => {
          const active = scope === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setScope(item.id)}
              className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                active ? 'text-[#0b0a0e] shadow-sm' : 'text-zinc-400 hover:text-zinc-100'
              }`}
              style={active ? { background: 'var(--color-accent)' } : undefined}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Month Grid */}
      <div className="app-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month - 1, 1))}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300"
            aria-label={tr('Previous month', 'Bulan sebelumnya')}
          >
            <ChevronLeft size={16} />
          </button>
          <h4 className="text-sm font-bold text-white capitalize">{monthLabel}</h4>
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month + 1, 1))}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300"
            aria-label={tr('Next month', 'Bulan berikutnya')}
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-zinc-500 uppercase">
          {weekdayLabels.map((lbl) => (
            <div key={lbl} className="py-1">{lbl}</div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell, idx) => {
            if (!cell) return <div key={`empty-${idx}`} className="min-h-[54px]" />;
            const isSelected = cell.iso === selectedDay;
            const isToday = cell.iso === todayIso;
            const dayMoods = scope !== 'wedding' ? (moodsByDate[cell.iso] || []) : [];
            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => setSelectedDay(cell.iso)}
                className={`min-h-[54px] py-1 px-0.5 rounded-xl flex flex-col items-center justify-between border text-xs tabular-nums transition-all ${
                  isSelected
                    ? 'bg-pink-500/20 border-pink-400/60 text-white font-bold'
                    : isToday
                    ? 'bg-white/[0.06] border-white/20 text-pink-300 font-semibold'
                    : 'bg-white/[0.02] border-transparent hover:bg-white/[0.05] text-zinc-300'
                }`}
              >
                <span className="leading-none">{cell.day}</span>
                {dayMoods.length > 0 && (
                  <div className="flex items-center justify-center gap-0.5 flex-wrap leading-none">
                    {dayMoods.map((m) => {
                      const st = getInitialStyle(m.initial);
                      return (
                        <span
                          key={`${cell.iso}-${m.user_id}`}
                          className={`inline-flex items-center gap-[1px] px-1 py-[1px] rounded-md border text-[8px] font-bold leading-none ${st.pill}`}
                          title={`${m.display_name}: ${m.mood_emoji} ${m.mood_text || ''}`}
                        >
                          <span>{m.initial}</span>
                          <span className="text-[9px]">{m.mood_emoji}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
                {cell.events.length > 0 ? (
                  <div className="flex items-center gap-0.5">
                    {cell.events.slice(0, 3).map((ev) => (
                      <span
                        key={ev.id}
                        className={`w-1.5 h-1.5 rounded-full ${getVisual(ev).dot}`}
                      />
                    ))}
                  </div>
                ) : (
                  <span className="h-1.5" />
                )}
              </button>
            );
          })}
        </div>

        {/* Compact H / L Mood Legend */}
        {scope !== 'wedding' && moodPeople.length > 0 && (
          <div className="pt-1.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-400">
            <div className="flex items-center gap-2.5">
              {moodPeople.map((p) => {
                const st = getInitialStyle(p.initial);
                return (
                  <span key={p.id} className="inline-flex items-center gap-1">
                    <span className={`w-4 h-4 rounded-md border text-[9px] font-bold flex items-center justify-center ${st.pill}`}>
                      {p.initial}
                    </span>
                    <span className="text-zinc-300">{p.display_name}</span>
                  </span>
                );
              })}
            </div>
            <span className="text-zinc-500">
              {tr('Auto-synced daily mood', 'Mood harian otomatis tersinkron')}
            </span>
          </div>
        )}
      </div>

      {/* Selected Day Panel */}
      <div className="app-card p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-zinc-200 truncate">
            {new Intl.DateTimeFormat(locale, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric'
            }).format(new Date(`${selectedDay}T00:00:00`))}
          </h4>
          <button
            type="button"
            onClick={() => openAddModal('moment', false)}
            className="text-[11px] font-semibold text-pink-300 hover:text-pink-200 inline-flex items-center gap-1 shrink-0"
          >
            <Plus size={12} />
            {tr('Add Note', 'Tambah Catatan')}
          </button>
        </div>

        {/* Auto-synced Daily Couple Mood Notes for Selected Date (H & L) */}
        {scope !== 'wedding' && moodPeople.length > 0 && (() => {
          const dayLogs = moodsByDate[selectedDay] || [];
          const logByUid = new Map(dayLogs.map((l) => [Number(l.user_id), l]));
          const myPerson = moodPeople.find((p) => p.is_me);
          const myDayLog = myPerson ? logByUid.get(Number(myPerson.id)) : null;
          return (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  {tr('Daily Mood Notes', 'Catatan Mood Harian')}
                </p>
                {myPerson && (
                  <button
                    type="button"
                    onClick={() => openMoodEditor(myDayLog)}
                    className="text-[10px] font-semibold hover:underline"
                    style={{ color: 'var(--color-accent)' }}
                  >
                    {myDayLog ? tr('Edit my mood', 'Ubah moodku') : tr('+ Set my mood', '+ Pasang moodku')}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {moodPeople.map((p) => {
                  const log = logByUid.get(Number(p.id));
                  const st = getInitialStyle(p.initial);
                  const inner = (
                    <>
                      <div
                        className={`w-7 h-7 rounded-full border text-xs font-extrabold flex items-center justify-center shrink-0 ${st.avatar}`}
                      >
                        {p.initial}
                      </div>
                      <div className="min-w-0 flex-1 text-left">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-zinc-100 truncate">{p.display_name}</span>
                          {log?.mood_emoji && <span className="text-sm leading-none">{log.mood_emoji}</span>}
                        </div>
                        <p className="text-[11px] text-zinc-300 truncate">
                          {log
                            ? log.mood_text || tr('Mood recorded', 'Mood tercatat')
                            : p.is_me
                            ? tr('Tap to log mood for this day', 'Ketuk untuk pasang mood hari ini')
                            : tr('No mood logged on this day', 'Belum ada mood di hari ini')}
                        </p>
                      </div>
                    </>
                  );

                  if (p.is_me) {
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => openMoodEditor(log)}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border transition-all active:scale-[0.98] hover:brightness-110 ${
                          log ? st.card : 'bg-white/[0.03] border-white/[0.08]'
                        }`}
                      >
                        {inner}
                      </button>
                    );
                  }

                  return (
                    <div
                      key={p.id}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border ${
                        log ? st.card : 'bg-white/[0.02] border-white/[0.06]'
                      }`}
                    >
                      {inner}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Calendar Mood Editor Modal */}
        {moodModalOpen &&
          createPortal(
            <div className="modal-overlay" onClick={() => setMoodModalOpen(false)}>
              <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between pb-2.5 border-b border-white/[0.08]">
                  <div>
                    <h3 className="font-bold text-base text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4" style={{ color: 'var(--color-accent)' }} />
                      {tr('Daily Mood', 'Mood Harian')}
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">{selectedDay}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMoodModalOpen(false)}
                    className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleSaveCalendarMood} className="space-y-3.5">
                  <div className="grid grid-cols-5 gap-2">
                    {PRESET_MOODS.map((item) => {
                      const active = moodEmoji === item.emoji;
                      return (
                        <button
                          key={item.emoji}
                          type="button"
                          onClick={() => {
                            setMoodEmoji(item.emoji);
                            if (!moodText.trim()) setMoodText(tr(item.en, item.id));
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
                      {selectedDay === todayIso
                        ? tr('Short note (auto-syncs with Home screen)', 'Catatan singkat (otomatis sinkron ke Beranda)')
                        : tr('Short note for this date', 'Catatan singkat untuk tanggal ini')}
                    </label>
                    <input
                      type="text"
                      value={moodText}
                      onChange={(e) => setMoodText(e.target.value)}
                      maxLength={80}
                      placeholder={tr('e.g. Happy day together...', 'cth. Hari yang menyenangkan...')}
                      className="input-field text-sm"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    {(moodsByDate[selectedDay] || []).some((l) => moodPeople.find((p) => p.is_me)?.id === l.user_id) && (
                      <button
                        type="button"
                        onClick={handleClearCalendarMood}
                        disabled={moodSaving}
                        className="btn-secondary text-xs text-rose-300 border-rose-500/30 px-3"
                        title={tr('Clear mood', 'Hapus mood')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button type="button" onClick={() => setMoodModalOpen(false)} className="btn-secondary flex-1 text-xs">
                      {tr('Cancel', 'Batal')}
                    </button>
                    <button type="submit" disabled={moodSaving} className="btn-primary flex-1 text-xs disabled:opacity-50">
                      {moodSaving ? tr('Saving…', 'Menyimpan…') : tr('Save Mood', 'Simpan Mood')}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )}

        {selectedEvents.length === 0 ? (
          (moodsByDate[selectedDay] || []).length === 0 && (
            <p className="text-xs text-zinc-500">
              {tr('Nothing logged on this date yet.', 'Belum ada catatan pada tanggal ini.')}
            </p>
          )
        ) : (
          <div className="space-y-2">
            {selectedEvents.map((ev) => {
              const vis = getVisual(ev);
              const Icon = vis.Icon;
              const isCouple = ev.source === 'couple';
              return (
                <div
                  key={ev.id}
                  className={`flex items-start gap-2.5 px-3 py-2.5 rounded-xl border ${vis.badge}`}
                >
                  <Icon size={14} className="shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold leading-snug">{ev.title}</p>
                    {vis.label && (
                      <p className="text-[10px] opacity-75 mt-0.5">{vis.label}</p>
                    )}
                    {ev.meta && (
                      <p className="text-[11px] opacity-85 mt-0.5 whitespace-pre-line">{ev.meta}</p>
                    )}

                    {/* Screenshot / Proof Attachments */}
                    {isCouple && ev.raw && (
                      <div className="mt-2 space-y-1.5">
                        {Array.isArray(ev.raw.attachments) && ev.raw.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {ev.raw.attachments.map((att, aIdx) => {
                              const isImg = /^image\//i.test(att.mime || '') || /\.(png|jpe?g|webp|gif|heic)$/i.test(att.url || '');
                              const fullUrl = getMediaUrl(att.url);
                              return (
                                <div key={`${att.url}-${aIdx}`} className="relative group">
                                  {isImg ? (
                                    <img
                                      src={fullUrl}
                                      alt={att.name || 'Proof'}
                                      onClick={() => openLightbox([fullUrl], 0)}
                                      className="w-14 h-14 object-cover rounded-lg border border-white/20 cursor-zoom-in"
                                    />
                                  ) : (
                                    <a
                                      href={fullUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/25 text-[10px] hover:bg-black/40 max-w-[140px] truncate"
                                    >
                                      <FileText size={11} className="shrink-0" />
                                      <span className="truncate">{att.name || 'PDF'}</span>
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => deleteEventAttachment(ev.raw.id, att.url)}
                                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] flex items-center justify-center shadow"
                                    title={tr('Remove proof', 'Hapus bukti')}
                                  >
                                    ×
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <label className="inline-flex items-center gap-1 text-[10px] font-semibold opacity-80 hover:opacity-100 cursor-pointer px-2 py-1 rounded-lg bg-black/20 hover:bg-black/30">
                          <Paperclip size={11} />
                          <span>
                            {uploadingForId === ev.raw.id
                              ? tr('Uploading…', 'Mengunggah…')
                              : tr('Upload Proof / Screenshot', 'Upload Screenshot / Bukti')}
                          </span>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            className="hidden"
                            disabled={uploadingForId === ev.raw.id}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) uploadEventAttachment(ev.raw.id, file);
                            }}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                  {isCouple && ev.raw && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePin(ev.raw)}
                        className={`p-1 rounded-lg hover:bg-black/20 ${ev.raw.is_pinned ? 'text-amber-300' : 'opacity-60 hover:opacity-100'}`}
                        title={ev.raw.is_pinned ? tr('Unpin', 'Lepas Sematan') : tr('Pin to Calm Card', 'Sematkan')}
                      >
                        <Pin size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(ev.raw)}
                        className="p-1 rounded-lg hover:bg-black/20 opacity-75 hover:opacity-100"
                        title={tr('Edit', 'Ubah')}
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(ev.raw)}
                        className="p-1 rounded-lg hover:bg-black/20 opacity-75 hover:opacity-100"
                        title={tr('Delete', 'Hapus')}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Upcoming Dates (compact) */}
      {upcomingList.length > 0 && (
        <div className="app-card p-3.5 space-y-2">
          <h4 className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
            {tr('Upcoming', 'Jadwal Terdekat')}
          </h4>
          <div className="space-y-1">
            {upcomingList.map((ev) => (
              <button
                key={`${ev.iso}-${ev.id}`}
                type="button"
                onClick={() => setSelectedDay(ev.iso)}
                className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${getVisual(ev).dot}`} />
                  <span className="text-xs text-zinc-200 truncate">{ev.title}</span>
                </div>
                <span className="text-[11px] text-zinc-400 tabular-nums whitespace-nowrap shrink-0">
                  {ev.iso}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Collapsible Time Capsule Letters (Surat Masa Depan) */}
      <TimeCapsuleSection
        weddingDate={overview?.settings?.wedding_date}
        engagementDate={overview?.settings?.engagement_date}
      />

      {/* Add / Edit Couple Journal Event Modal */}
      {modalOpen && createPortal(
        <div
          className="modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <form onSubmit={handleSave} className="modal-card w-full max-w-md space-y-3.5 border border-white/10">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editing
                  ? tr('Edit Calendar Note', 'Ubah Catatan Kalender')
                  : tr('New Calendar Note', 'Catatan Kalender Baru')}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-zinc-400">{tr('Category', 'Kategori')}</label>
              <div className="grid grid-cols-2 gap-1.5">
                {COUPLE_CATEGORIES.map((c) => {
                  const meta = getCoupleCatMeta(c.key, tr);
                  const Icon = meta.Icon;
                  const active = form.category === c.key;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setForm((p) => ({
                        ...p,
                        category: c.key,
                        is_pinned: c.key === 'reminder' ? true : p.is_pinned
                      }))}
                      className={`px-2.5 py-2 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 text-left transition-all ${
                        active ? meta.badge : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Icon size={13} className="shrink-0" />
                      <span className="truncate">{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[11px] font-semibold text-zinc-400">{tr('Title', 'Judul')}</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder={tr('e.g. Pause before replying', 'cth. Jeda 30 menit sebelum balas chat')}
                  className="input-field w-full text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-zinc-400">{tr('Date', 'Tanggal')}</label>
                <input
                  type="date"
                  value={form.event_date}
                  onChange={(e) => setForm((p) => ({ ...p, event_date: e.target.value }))}
                  className="input-field w-full text-xs"
                  required
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-zinc-400">
                {tr('Details / Reflection (Optional)', 'Cerita / Poin Lengkap (Opsional)')}
              </label>
              <textarea
                rows={3}
                value={form.content}
                onChange={(e) => setForm((p) => ({ ...p, content: e.target.value }))}
                placeholder={tr(
                  'Write what happened, what we agreed on, or why we are grateful…',
                  'Tulis singkat apa yang perlu diingat, kesepakatan, atau hal yang disyukuri…'
                )}
                className="input-field w-full text-xs resize-none"
              />
            </div>

            {/* Attach Screenshot / Proof inside Modal */}
            <div className="space-y-1.5">
              <input
                ref={modalFileRef}
                type="file"
                accept="image/*,application/pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  if (files.length) setPendingFiles((p) => [...p, ...files].slice(0, 6));
                }}
              />
              <button
                type="button"
                onClick={() => modalFileRef.current?.click()}
                className="w-full py-2 px-3 rounded-xl border border-dashed border-white/20 hover:border-pink-400/50 bg-white/[0.02] text-xs text-zinc-300 flex items-center justify-center gap-1.5 transition-colors"
              >
                <Upload size={13} />
                <span>{tr('Attach Screenshot / Chat Proof / PDF', 'Lampirkan Screenshot / Bukti Chat / PDF')}</span>
              </button>
              {pendingFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {pendingFiles.map((f, idx) => (
                    <span key={idx} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-pink-500/15 text-pink-200 text-[10px]">
                      <span className="max-w-[120px] truncate">{f.name}</span>
                      <button
                        type="button"
                        onClick={() => setPendingFiles((p) => p.filter((_, i) => i !== idx))}
                        className="hover:text-white"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.is_pinned)}
                onChange={(e) => setForm((p) => ({ ...p, is_pinned: e.target.checked }))}
                className="rounded border-white/20 bg-black/40 accent-pink-500"
              />
              {tr('Pin to "When We Argue" calm card', 'Sematkan ke kartu "Saat Lagi Berantem"')}
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="btn-secondary text-xs py-2 px-3.5"
              >
                {tr('Cancel', 'Batal')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-primary text-xs py-2 px-4"
              >
                {saving ? tr('Saving…', 'Menyimpan…') : tr('Save', 'Simpan')}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
}
