import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalIcon, Download, CheckSquare, Store, FileText, Heart } from 'lucide-react';
import { useLanguage } from '../i18n';
import { useUi } from './UiProvider';

const EVENT_COLORS = {
  milestone: { dot: 'bg-pink-400', badge: 'bg-pink-500/15 text-pink-300 border-pink-400/25', Icon: Heart },
  task: { dot: 'bg-sky-400', badge: 'bg-sky-500/15 text-sky-300 border-sky-400/25', Icon: CheckSquare },
  vendor: { dot: 'bg-amber-400', badge: 'bg-amber-500/15 text-amber-300 border-amber-400/25', Icon: Store },
  meeting: { dot: 'bg-purple-400', badge: 'bg-purple-500/15 text-purple-300 border-purple-400/25', Icon: FileText }
};

export default function WeddingCalendarTab({ overview, tasks = [], vendors = [], notes = [] }) {
  const { tr, locale } = useLanguage();
  const { toast } = useUi();

  const todayIso = new Date().toISOString().slice(0, 10);
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState(todayIso);
  const [exporting, setExporting] = useState(false);

  const eventsByDate = useMemo(() => {
    const map = {};
    const push = (iso, ev) => {
      if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      if (!map[iso]) map[iso] = [];
      map[iso].push(ev);
    };

    const settings = overview?.settings;
    if (settings?.engagement_date) {
      push(settings.engagement_date, {
        id: 'ms-lamaran',
        type: 'milestone',
        title: tr('Lamaran / Engagement Day', 'Hari Lamaran / Tunangan'),
        meta: settings.title || ''
      });
    }
    if (settings?.wedding_date) {
      push(settings.wedding_date, {
        id: 'ms-wedding',
        type: 'milestone',
        title: tr('Wedding Day', 'Hari Pernikahan'),
        meta: settings.title || ''
      });
    }
    tasks.forEach((t) => {
      if (t.due_date) {
        push(t.due_date, {
          id: `t-${t.id}`,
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
          type: 'vendor',
          title: `${v.name}`,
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
          type: 'meeting',
          title: n.topic,
          meta: n.location || tr('Meeting / MoM', 'Rapat / MoM')
        });
      }
    });

    return map;
  }, [overview, tasks, vendors, notes, tr]);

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
      .slice(0, 8)
      .flatMap(([iso, evs]) => evs.map((e) => ({ ...e, iso })));
  }, [eventsByDate, todayIso]);

  const handleExportIcs = async () => {
    setExporting(true);
    try {
      const res = await fetch('/api/wedding/calendar.ics', { credentials: 'include' });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Ours-Wedding-Calendar.ics';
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
    <div className="space-y-4">
      {/* Header */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-pink-500/15 text-pink-400 flex items-center justify-center shrink-0">
            <CalIcon size={18} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">
              {tr('Shared Couple Calendar', 'Kalender Bersama')}
            </h3>
            <p className="text-[11px] text-zinc-400">
              {tr('Milestones, tasks, vendor due dates & meetings', 'Tanggal penting, tugas, jatuh tempo vendor & rapat')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleExportIcs}
          disabled={exporting}
          className="px-3 py-2 rounded-xl bg-pink-500/15 hover:bg-pink-500/25 border border-pink-400/25 text-pink-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
        >
          <Download size={14} />
          {exporting ? tr('Exporting…', 'Mengekspor…') : tr('Export .ics', 'Ekspor .ics')}
        </button>
      </div>

      {/* Month grid */}
      <div className="card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month - 1, 1))}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300"
            aria-label={tr('Previous month', 'Bulan sebelumnya')}
          >
            <ChevronLeft size={16} />
          </button>
          <h4 className="text-sm font-bold text-white capitalize">{monthLabel}</h4>
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month + 1, 1))}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300"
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
            if (!cell) return <div key={`empty-${idx}`} className="h-12" />;
            const isSelected = cell.iso === selectedDay;
            const isToday = cell.iso === todayIso;
            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => setSelectedDay(cell.iso)}
                className={`h-12 rounded-xl flex flex-col items-center justify-center gap-1 border text-xs tabular-nums transition-all ${
                  isSelected
                    ? 'bg-pink-500/20 border-pink-400/60 text-white font-bold'
                    : isToday
                    ? 'bg-white/[0.06] border-white/20 text-pink-300 font-semibold'
                    : 'bg-white/[0.02] border-transparent hover:bg-white/[0.05] text-zinc-300'
                }`}
              >
                <span>{cell.day}</span>
                {cell.events.length > 0 && (
                  <div className="flex items-center gap-0.5">
                    {cell.events.slice(0, 3).map((ev) => (
                      <span
                        key={ev.id}
                        className={`w-1.5 h-1.5 rounded-full ${EVENT_COLORS[ev.type]?.dot || 'bg-zinc-400'}`}
                      />
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-3 pt-2 border-t border-white/5 text-[10px] text-zinc-400">
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-pink-400" />{tr('Milestones', 'Tanggal Penting')}</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-400" />{tr('Tasks', 'Tugas')}</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400" />{tr('Vendor Due', 'Jatuh Tempo Vendor')}</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-purple-400" />{tr('Meetings', 'Rapat')}</span>
        </div>
      </div>

      {/* Selected Day Details */}
      <div className="card p-4 space-y-2.5">
        <h4 className="text-xs font-bold text-zinc-200 uppercase tracking-wide">
          {new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${selectedDay}T00:00:00`))}
        </h4>
        {selectedEvents.length === 0 ? (
          <p className="text-xs text-zinc-500">{tr('No events scheduled on this date.', 'Tidak ada jadwal pada tanggal ini.')}</p>
        ) : (
          <div className="space-y-2">
            {selectedEvents.map((ev) => {
              const cfg = EVENT_COLORS[ev.type] || EVENT_COLORS.task;
              const Icon = cfg.Icon;
              return (
                <div key={ev.id} className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border ${cfg.badge}`}>
                  <Icon size={14} className="shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold truncate">{ev.title}</p>
                    {ev.meta && <p className="text-[11px] opacity-80 truncate">{ev.meta}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Upcoming list */}
      {upcomingList.length > 0 && (
        <div className="card p-4 space-y-2.5">
          <h4 className="text-xs font-bold text-zinc-300 uppercase tracking-wide">
            {tr('Next Upcoming Dates', 'Jadwal Terdekat')}
          </h4>
          <div className="space-y-1.5">
            {upcomingList.map((ev) => {
              const cfg = EVENT_COLORS[ev.type] || EVENT_COLORS.task;
              return (
                <button
                  key={`${ev.iso}-${ev.id}`}
                  type="button"
                  onClick={() => setSelectedDay(ev.iso)}
                  className="w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${cfg.dot}`} />
                    <span className="text-xs text-zinc-200 truncate">{ev.title}</span>
                  </div>
                  <span className="text-[11px] text-zinc-400 tabular-nums whitespace-nowrap shrink-0">
                    {ev.iso}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
