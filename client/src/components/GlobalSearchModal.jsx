import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  X,
  MessageCircle,
  FileText,
  FolderCheck,
  Store,
  CheckSquare,
  CalendarDays,
  Wallet,
  ArrowRight
} from 'lucide-react';
import { apiGet } from '../hooks/useApi';
import { useLanguage } from '../i18n';

function formatRp(n) {
  return `Rp ${Math.round(Number(n || 0)).toLocaleString('id-ID')}`;
}

export default function GlobalSearchModal({ open, onClose }) {
  const { tr } = useLanguage();
  const navigate = useNavigate();
  const inputRef = useRef(null);

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setData(null);
      return;
    }
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setData(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await apiGet(`/api/search?q=${encodeURIComponent(trimmed)}`);
        if (!cancelled) setData(res);
      } catch {
        if (!cancelled) setData(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  if (!open) return null;

  const go = (path) => {
    onClose?.();
    navigate(path);
  };

  const results = data?.results || {};
  const sections = [
    {
      key: 'documents',
      label: tr('Documents & KUA', 'Berkas & KUA'),
      Icon: FolderCheck,
      color: 'text-amber-300',
      items: (results.documents || []).map((d) => ({
        id: d.id,
        title: d.title,
        sub: `${d.category.replace('_', ' ')} · ${d.status}${d.file_name ? ` · ${d.file_name}` : ''}`,
        onClick: () => go('/wedding?tab=prep&sub=docs')
      }))
    },
    {
      key: 'vendors',
      label: tr('Vendors', 'Vendor'),
      Icon: Store,
      color: 'text-pink-300',
      items: (results.vendors || []).map((v) => ({
        id: v.id,
        title: v.name,
        sub: `${v.category} · ${v.status}${v.contact_info ? ` · ${v.contact_info}` : ''}`,
        onClick: () => go('/wedding?tab=prep&sub=vendors')
      }))
    },
    {
      key: 'notes',
      label: tr('Meetings & Notes', 'Rapat & Catatan'),
      Icon: FileText,
      color: 'text-sky-300',
      items: (results.notes || []).map((n) => ({
        id: n.id,
        title: n.topic,
        sub: `${n.meeting_date || n.event_phase} · ${(n.decisions || n.content || '').slice(0, 70)}`,
        onClick: () => go('/wedding?tab=calendar&sub=notes')
      }))
    },
    {
      key: 'tasks',
      label: tr('Wedding Tasks', 'Tugas Pernikahan'),
      Icon: CheckSquare,
      color: 'text-emerald-300',
      items: (results.tasks || []).map((t) => ({
        id: t.id,
        title: t.title,
        sub: `${t.is_completed ? tr('Done', 'Selesai') : tr('Open', 'Belum')} · ${t.assigned_to || 'together'}${t.due_date ? ` · ${t.due_date}` : ''}`,
        onClick: () => go('/wedding?tab=prep&sub=checklist')
      }))
    },
    {
      key: 'calendar',
      label: tr('Shared Calendar & Journal', 'Kalender & Buku Kita'),
      Icon: CalendarDays,
      color: 'text-rose-300',
      items: (results.calendar || []).map((ev) => ({
        id: ev.id,
        title: ev.title,
        sub: `${ev.event_date} · ${(ev.content || '').slice(0, 70)}`,
        onClick: () => go('/wedding?tab=calendar&sub=calendar')
      }))
    },
    {
      key: 'finance',
      label: tr('Finance & Budget', 'Keuangan & Anggaran'),
      Icon: Wallet,
      color: 'text-violet-300',
      items: (results.finance || []).map((f) => ({
        id: `${f.ledger}-${f.id}`,
        title: `${f.category} · ${formatRp(f.amount)}`,
        sub: `${f.date} · ${f.note || (f.ledger === 'wedding' ? tr('Wedding Ledger', 'Dana Nikah') : tr('Daily Finance', 'Keuangan Harian'))}`,
        onClick: () => go(f.ledger === 'wedding' ? '/wedding?tab=dana&sub=budget' : '/finance')
      }))
    },
    {
      key: 'chat',
      label: tr('Chat Messages', 'Pesan Obrolan'),
      Icon: MessageCircle,
      color: 'text-cyan-300',
      items: (results.chat || []).map((m) => ({
        id: m.id,
        title: m.text,
        sub: `${m.sender_name} · ${new Date(m.created_at).toLocaleDateString()}`,
        onClick: () => go(`/chat/${m.partner_id}`)
      }))
    }
  ].filter((sec) => sec.items.length > 0);

  return createPortal(
    <div
      className="fixed inset-0 z-[105] bg-black/80 backdrop-blur-md flex items-start justify-center p-3 sm:p-6 pt-safe animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="w-full max-w-xl rounded-3xl bg-[#141219] border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[82dvh] mt-2 sm:mt-8">
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-white/10">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr(
              'Search chat, KUA docs, vendors, meetings, tasks, finance…',
              'Cari chat, berkas KUA, vendor, rapat, tugas, keuangan…'
            )}
            className="flex-1 bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded-full text-zinc-400 hover:text-white hover:bg-white/10"
              aria-label={tr('Clear', 'Hapus')}
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold text-zinc-400 hover:text-white px-2 py-1 rounded-lg hover:bg-white/10"
          >
            {tr('Close', 'Tutup')}
          </button>
        </div>

        {/* Results Body */}
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {query.trim().length < 2 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-xs text-zinc-400">
                {tr(
                  'Type at least 2 characters to search across all Ours data.',
                  'Ketik minimal 2 huruf untuk mencari di seluruh data Ours.'
                )}
              </p>
              <div className="flex flex-wrap justify-center gap-1.5 pt-2">
                {['KUA', 'Catering', 'DP', 'Venue', 'Lamaran'].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setQuery(chip)}
                    className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-zinc-300 border border-white/10"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          ) : loading ? (
            <div className="py-12 flex justify-center">
              <div className="spinner !w-6 !h-6" />
            </div>
          ) : sections.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              {tr(`No results found for "${query.trim()}"`, `Tidak ada hasil untuk "${query.trim()}"`)}
            </div>
          ) : (
            sections.map(({ key, label, Icon, color, items }) => (
              <div key={key} className="space-y-1.5">
                <div className="flex items-center gap-1.5 px-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  <Icon className={`w-3.5 h-3.5 ${color}`} />
                  <span>{label}</span>
                  <span className="text-zinc-600 tabular-nums">({items.length})</span>
                </div>
                <div className="space-y-1">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className="w-full text-left px-3 py-2.5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-zinc-100 truncate">{item.title}</p>
                        {item.sub && (
                          <p className="text-[10px] text-zinc-400 truncate mt-0.5">{item.sub}</p>
                        )}
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
