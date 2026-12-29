import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Bell,
  CheckCheck,
  MessageCircle,
  Heart,
  Sparkles,
  Wallet,
  CalendarClock,
  Info
} from 'lucide-react';
import { apiGet, apiPost, apiPatch } from '../hooks/useApi';
import { useLanguage } from '../i18n';

function getCategoryMeta(category) {
  switch (category) {
    case 'chat':
      return { Icon: MessageCircle, color: 'text-sky-400', bg: 'bg-sky-500/15' };
    case 'posts':
      return { Icon: Heart, color: 'text-rose-400', bg: 'bg-rose-500/15' };
    case 'stories':
      return { Icon: Sparkles, color: 'text-amber-300', bg: 'bg-amber-500/15' };
    case 'finance':
      return { Icon: Wallet, color: 'text-emerald-400', bg: 'bg-emerald-500/15' };
    case 'wedding':
      return { Icon: Heart, color: 'text-pink-400', bg: 'bg-pink-500/15' };
    case 'reminders':
      return { Icon: CalendarClock, color: 'text-orange-400', bg: 'bg-orange-500/15' };
    default:
      return { Icon: Info, color: 'text-zinc-300', bg: 'bg-zinc-500/15' };
  }
}

export default function NotificationCenterModal({ open, onClose, onUnreadChange }) {
  const { tr, locale } = useLanguage();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const data = await apiGet('/api/push/notifications?limit=40');
      const rawList = data.notifications || [];
      const hadUnread = (data.unreadCount || 0) > 0 || rawList.some((n) => !n.is_read);
      // Auto-mark all as read immediately when opening notifications; preserve subtle highlight for just-seen items
      setItems(rawList.map((n) => ({ ...n, was_unread: !n.is_read, is_read: true })));
      onUnreadChange?.(0);
      if (hadUnread) {
        apiPost('/api/push/notifications/read-all', {}).catch(() => {});
      }
    } catch {
      // non-fatal
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      loadNotifications();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const formatTime = (iso) => {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(iso));
    } catch {
      return '';
    }
  };

  const handleMarkAll = async () => {
    setMarkingAll(true);
    try {
      await apiPost('/api/push/notifications/read-all', {});
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true, was_unread: false })));
      onUnreadChange?.(0);
    } catch {
      // ignore
    } finally {
      setMarkingAll(false);
    }
  };

  const handleItemClick = async (n) => {
    if (!n.is_read) {
      try {
        await apiPatch(`/api/push/notifications/${n.id}/read`, {});
        setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true, was_unread: false } : x)));
        const nextUnread = items.filter((x) => !x.is_read && x.id !== n.id).length;
        onUnreadChange?.(nextUnread);
      } catch {
        // ignore
      }
    }
    onClose?.();
    if (n.url) {
      navigate(n.url);
    }
  };

  const unreadCount = items.filter((n) => !n.is_read).length;

  return createPortal(
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="modal-card w-full max-w-md max-h-[85dvh] flex flex-col p-0 overflow-hidden border border-white/10">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-pink-500/15 text-pink-400 flex items-center justify-center shrink-0">
              <Bell size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                {tr('Notifications', 'Notifikasi')}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {unreadCount > 0
                  ? tr(`${unreadCount} unread`, `${unreadCount} belum dibaca`)
                  : tr('All caught up', 'Semua sudah dibaca')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAll}
                disabled={markingAll}
                className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-pink-300 flex items-center gap-1 transition-colors"
              >
                <CheckCheck size={13} />
                <span>{tr('Read all', 'Baca semua')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
              aria-label={tr('Close', 'Tutup')}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/5">
          {loading && items.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-400">
              <div className="spinner !w-6 !h-6" />
              <span className="text-xs">{tr('Loading notifications…', 'Memuat notifikasi…')}</span>
            </div>
          ) : items.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-2">
              <Bell size={28} className="mx-auto text-zinc-600" />
              <p className="text-sm font-semibold text-zinc-300">
                {tr('No notifications yet', 'Belum ada notifikasi')}
              </p>
              <p className="text-xs text-zinc-500">
                {tr(
                  'Chat messages, wedding updates, RSVPs, and reminders will appear here.',
                  'Pesan chat, update pernikahan, RSVP, dan pengingat akan muncul di sini.'
                )}
              </p>
            </div>
          ) : (
            items.map((n) => {
              const { Icon, color, bg } = getCategoryMeta(n.category);
              const highlight = !n.is_read || n.was_unread;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleItemClick(n)}
                  className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-white/[0.04] ${
                    highlight ? 'bg-pink-500/[0.05]' : ''
                  }`}
                >
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${bg} ${color}`}>
                    <Icon size={15} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className={`text-xs leading-snug truncate ${highlight ? 'font-bold text-white' : 'font-medium text-zinc-200'}`}>
                        {n.title}
                      </p>
                      {highlight && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-pink-500/20 text-pink-300 font-semibold shrink-0">
                          {tr('New', 'Baru')}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2 leading-relaxed">
                      {n.body}
                    </p>
                    <p className="text-[10px] text-zinc-500 mt-1 tabular-nums">
                      {formatTime(n.created_at)}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
