import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import {
  CalendarDays,
  Clock,
  MapPin,
  Store,
  Users,
  Phone,
  Printer,
  ShieldCheck,
  MessageCircle
} from 'lucide-react';
import { buildWaUrl } from '../utils/whatsapp';

export default function PublicWoPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('rundown'); // rundown | vendors | tables

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/public/wo/${encodeURIComponent(token || '')}`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Link tidak ditemukan atau sedang nonaktif.');
        return json;
      })
      .then((json) => {
        if (!cancelled) {
          setData(json);
          setError('');
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0a0e] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="spinner !w-9 !h-9 mx-auto" />
          <p className="text-xs text-zinc-400">Memuat jadwal panitia…</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#0b0a0e] flex items-center justify-center p-6">
        <div className="max-w-sm w-full app-card p-6 text-center space-y-2">
          <h1 className="text-base font-bold text-white">Tautan Panitia / WO Tidak Aktif</h1>
          <p className="text-xs text-zinc-400">{error || 'Periksa kembali tautan dari mempelai.'}</p>
        </div>
      </div>
    );
  }

  const { event, summary, rundown = [], vendors = [], tables = [], guests = [] } = data;
  const phaseLabel = {
    lamaran: 'Lamaran',
    akad: 'Akad Nikah',
    resepsi: 'Resepsi'
  };

  const rundownByPhase = ['lamaran', 'akad', 'resepsi']
    .map((p) => ({ phase: p, label: phaseLabel[p], items: rundown.filter((r) => r.event_phase === p) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="min-h-screen bg-[#0b0a0e] text-zinc-100 pb-12">
      <div className="max-w-3xl mx-auto px-4 pt-6 space-y-4">
        {/* Header Card */}
        <div className="app-card p-5 space-y-3 border border-pink-400/20">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-pink-500/15 text-pink-300 border border-pink-400/30 text-[10px] font-bold uppercase tracking-wider">
                <ShieldCheck className="w-3 h-3" />
                Panduan Panitia / WO (Read-Only)
              </span>
              <h1 className="text-xl sm:text-2xl font-extrabold text-white mt-2">{event.title}</h1>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-secondary text-xs py-2 px-3 shrink-0 print:hidden"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak / PDF
            </button>
          </div>

          <div className="flex flex-wrap gap-3 text-xs text-zinc-300">
            {event.engagement_date && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-pink-300" />
                Lamaran: <strong>{event.engagement_date}</strong>
              </span>
            )}
            {event.wedding_date && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-emerald-300" />
                Pernikahan: <strong>{event.wedding_date}</strong>
              </span>
            )}
            {event.event_time && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-sky-300" />
                {event.event_time}
              </span>
            )}
            {event.venue && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-300" />
                {event.venue}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.08] text-center">
            <div className="app-card-elevated py-2 px-2">
              <p className="text-base font-bold text-white tabular-nums">{summary.rundownCount}</p>
              <p className="text-[10px] text-zinc-400">Agenda Rundown</p>
            </div>
            <div className="app-card-elevated py-2 px-2">
              <p className="text-base font-bold text-white tabular-nums">{summary.vendorCount}</p>
              <p className="text-[10px] text-zinc-400">Vendor & PIC</p>
            </div>
            <div className="app-card-elevated py-2 px-2">
              <p className="text-base font-bold text-emerald-300 tabular-nums">{summary.confirmedPax} pax</p>
              <p className="text-[10px] text-zinc-400">Tamu Hadir</p>
            </div>
          </div>
        </div>

        {/* 3 Clean Tabs */}
        <div className="grid grid-cols-3 bg-[#141219] p-1 rounded-2xl border border-white/[0.08] gap-1 print:hidden">
          {[
            { id: 'rundown', label: 'Rundown', Icon: Clock },
            { id: 'vendors', label: 'Vendor & PIC', Icon: Store },
            { id: 'tables', label: 'Meja & Tamu', Icon: Users }
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`py-2 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all ${
                tab === id ? 'bg-pink-400 text-[#0b0a0e] font-bold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* RUNDOWN */}
        {tab === 'rundown' && (
          rundownByPhase.length === 0 ? (
            <div className="app-card p-8 text-center text-xs text-zinc-500">Belum ada jadwal rundown.</div>
          ) : (
            <div className="space-y-4">
              {rundownByPhase.map((grp) => (
                <div key={grp.phase} className="app-card p-4 space-y-2.5">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-pink-300">{grp.label}</h2>
                  <div className="space-y-2">
                    {grp.items.map((item) => (
                      <div key={item.id} className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-start gap-3">
                        <div className="text-xs font-bold text-pink-200 tabular-nums shrink-0 min-w-[76px]">
                          {item.start_time}{item.end_time ? `–${item.end_time}` : ''}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white">{item.title}</p>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            PIC: <span className="text-zinc-200">{item.pic || 'Panitia / WO'}</span>
                            {item.location ? ` · ${item.location}` : ''}
                          </p>
                          {item.notes && <p className="text-[11px] text-zinc-400 mt-1">{item.notes}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {/* VENDORS */}
        {tab === 'vendors' && (
          vendors.length === 0 ? (
            <div className="app-card p-8 text-center text-xs text-zinc-500">Belum ada data vendor.</div>
          ) : (
            <div className="space-y-2">
              {vendors.map((v) => {
                const wa = buildWaUrl(v.contact_info, `Halo ${v.name}, saya panitia/WO acara ${event.title}.`);
                const tel = String(v.contact_info || '').replace(/[^\d+]/g, '');
                return (
                  <div key={v.id} className="app-card p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{v.name}</p>
                      <p className="text-[11px] text-zinc-400">
                        {v.category} · {v.event_phase === 'lamaran' ? 'Lamaran' : 'Pernikahan'}
                      </p>
                      {v.contact_info && (
                        <p className="text-[11px] text-zinc-300 mt-0.5 tabular-nums">{v.contact_info}</p>
                      )}
                    </div>
                    {v.contact_info && (
                      <div className="flex items-center gap-1.5 shrink-0 print:hidden">
                        {tel.length >= 6 && (
                          <a
                            href={`tel:${tel}`}
                            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
                            title="Telepon"
                          >
                            <Phone className="w-4 h-4" />
                          </a>
                        )}
                        {wa && (
                          <a
                            href={wa}
                            target="_blank"
                            rel="noreferrer"
                            className="p-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300"
                            title="WhatsApp"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}

        {/* TABLES & GUESTS */}
        {tab === 'tables' && (
          <div className="space-y-4">
            {tables.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {tables.map((tb) => {
                  const seated = guests.filter((g) => g.table_name === tb.name);
                  const paxCount = seated.reduce((s, g) => s + Number(g.pax || 1), 0);
                  return (
                    <div key={tb.id} className="app-card p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-bold text-white">{tb.name}</p>
                          {tb.zone && <p className="text-[10px] text-zinc-400">{tb.zone}</p>}
                        </div>
                        <span className="text-[11px] font-bold text-pink-300 tabular-nums">
                          {paxCount}/{tb.capacity} pax
                        </span>
                      </div>
                      {seated.length > 0 ? (
                        <ul className="space-y-1 text-[11px] text-zinc-300">
                          {seated.map((g) => (
                            <li key={g.id} className="flex justify-between gap-2">
                              <span className="truncate">• {g.name}</span>
                              <span className="text-zinc-500 shrink-0 tabular-nums">{g.pax} pax</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[10px] text-zinc-500">Belum ada tamu di meja ini</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="app-card p-4 space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Daftar Tamu Hadir & Diundang ({guests.length})
              </h2>
              {guests.length === 0 ? (
                <p className="text-xs text-zinc-500">Belum ada tamu terkonfirmasi.</p>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {guests.map((g) => (
                    <div key={g.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-zinc-100 truncate">{g.name}</p>
                        <p className="text-[10px] text-zinc-400">
                          {g.side}{g.table_name ? ` · Meja ${g.table_name}` : ''}
                        </p>
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        g.invitation_status === 'confirmed'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-white/10 text-zinc-300'
                      }`}>
                        {g.invitation_status === 'confirmed' ? `Hadir (${g.pax})` : `Diundang (${g.pax})`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <p className="text-center text-[10px] text-zinc-600 pt-2">
          Halaman koordinasi panitia — hanya menampilkan jadwal, kontak vendor, dan denah tamu tanpa data keuangan pribadi.
        </p>
      </div>
    </div>
  );
}
