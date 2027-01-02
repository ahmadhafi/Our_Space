import { apiGet } from '../hooks/useApi';
import { usePageVisible } from '../hooks/usePageVisible';
import { getMediaUrl } from '../utils/media';
import { useLanguage } from '../i18n';
import { useNavigate } from 'react-router-dom';
import useSWR from 'swr';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';

function isOnline(lastSeen) {
  if (!lastSeen) return false;
  return Date.now() - new Date(lastSeen).getTime() < 2 * 60 * 1000;
}

export default function ChatList() {
  const navigate = useNavigate();
  const { t, tr, locale } = useLanguage();
  const isVisible = usePageVisible();

  const { data, error } = useSWR('/api/chat', apiGet, {
    refreshInterval: isVisible ? 5000 : 0,
    revalidateOnFocus: true
  });
  const chats = data?.chats || [];
  const loading = !data && !error;

  const formatTime = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const isToday =
      date.getDate() === now.getDate() &&
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear();

    if (isToday) {
      return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
  };

  return (
    <div className="animate-fade-in px-4 pb-20">
      <h1 className="text-2xl font-bold mb-6 text-white tracking-tight">
        {t('chat.title')}
      </h1>

      {loading ? (
        <div className="app-card p-4 space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="w-12 h-12 rounded-full shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-32 rounded-md" />
                <Skeleton className="h-3 w-48 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      ) : chats.length === 0 ? (
        <EmptyState
          icon="💬"
          title={tr('No chats yet', 'Belum ada obrolan')}
          description={tr('Start a private conversation with your partner.', 'Mulai obrolan pribadi dengan pasanganmu.')}
        />
      ) : (
        <div className="app-card overflow-hidden divide-y divide-white/[0.07]">
          {chats.map((chat) => {
            const latest = chat.latest_message;
            const online = isOnline(chat.last_seen);
            return (
              <button
                key={chat.id}
                type="button"
                className="w-full text-left flex items-center gap-4 p-4 hover:bg-white/[0.04] active:bg-white/[0.06] cursor-pointer transition-colors"
                onClick={() => navigate(`/chat/${chat.id}`)}
              >
                {/* Avatar + Online Dot */}
                <div className="relative flex-shrink-0">
                  <div className="w-12 h-12 rounded-full overflow-hidden bg-[#1c1c22] border border-white/[0.08]">
                    {chat.avatar ? (
                      <img src={getMediaUrl(chat.avatar)} className="w-full h-full object-cover" alt="" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-200 text-lg font-bold">
                        {chat.username.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  {online && (
                    <span
                      className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-[#131316]"
                      title={tr('Online', 'Aktif')}
                    />
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-baseline mb-1">
                    <h3 className="font-bold text-zinc-100 truncate">
                      {chat.display_name || chat.username}
                    </h3>
                    <span className="text-xs text-zinc-500 flex-shrink-0 ml-2 tabular-nums">
                      {latest ? formatTime(latest.created_at) : ''}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    {chat.is_typing ? (
                      <p className="text-sm font-medium animate-pulse truncate" style={{ color: 'var(--color-accent)' }}>
                        {tr('typing...', 'sedang mengetik...')}
                      </p>
                    ) : (
                      <p
                        className={`text-sm truncate ${
                          chat.unread_count > 0 ? 'text-zinc-100 font-medium' : 'text-zinc-400'
                        }`}
                      >
                        {latest ? (
                          latest.is_deleted ? (
                            <span className="italic text-zinc-500">{tr('Message unsent', 'Pesan ditarik')}</span>
                          ) : latest.text ? (
                            latest.text
                          ) : (
                            <span className="italic flex items-center gap-1">
                              {latest.media_type === 'image' && tr('📷 Photo', '📷 Foto')}
                              {latest.media_type === 'video' && tr('🎥 Video', '🎥 Video')}
                              {latest.media_type === 'audio' && tr('🎤 Voice Message', '🎤 Pesan Suara')}
                              {!latest.media_type && latest.msg_kind === 'sticker' && tr('✨ Sticker', '✨ Stiker')}
                              {!latest.media_type && latest.msg_kind === 'location' && tr('📍 Location', '📍 Lokasi')}
                              {!latest.media_type && latest.msg_kind === 'event' && tr('📅 Event', '📅 Acara')}
                            </span>
                          )
                        ) : (
                          tr('Tap to start chatting', 'Ketuk untuk mulai mengobrol')
                        )}
                      </p>
                    )}

                    {chat.unread_count > 0 && (
                      <div
                        className="min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center flex-shrink-0 ml-2 tabular-nums"
                        style={{ background: 'var(--color-accent)' }}
                      >
                        <span className="text-[#09090b] text-[10px] font-bold">{chat.unread_count}</span>
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
