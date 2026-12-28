import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import useSWR from 'swr';
import {
  ChevronLeft,
  ChevronRight,
  Phone,
  Video,
  Search,
  UserRound,
  Image as ImageIcon,
  FileText,
  Link2,
  Mic,
  Pin,
  CalendarDays,
  ExternalLink,
  Play,
  ArrowUpRight,
  Globe,
  Clock,
  Sparkles
} from 'lucide-react';
import { apiGet } from '../hooks/useApi';
import { useLanguage } from '../i18n';
import { getMediaUrl } from '../utils/media';
import { useUi } from './UiProvider';

function formatPresence(partner, tr, locale) {
  if (!partner) return '';
  if (partner.is_typing) return tr('typing...', 'sedang mengetik...');
  if (!partner.last_seen) return `@${partner.username}`;
  const diffMs = Date.now() - new Date(partner.last_seen).getTime();
  if (diffMs < 2 * 60 * 1000) return tr('Online', 'Aktif');
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return tr(`Last seen ${mins}m ago`, `Terakhir aktif ${mins} mnt lalu`);
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return tr(`Last seen ${hrs}h ago`, `Terakhir aktif ${hrs} jam lalu`);
  return tr(
    `Last seen ${new Date(partner.last_seen).toLocaleDateString(locale, { month: 'short', day: 'numeric' })}`,
    `Terakhir aktif ${new Date(partner.last_seen).toLocaleDateString(locale, { month: 'short', day: 'numeric' })}`
  );
}

function formatSize(bytes) {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatCallDuration(sec) {
  if (!sec || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

function getHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export default function ChatPartnerProfileModal({
  open,
  partnerId,
  initialPartner,
  currentUserId,
  onClose,
  onStartCall,
  onOpenSearch,
  onJumpToMessage
}) {
  const { tr, locale } = useLanguage();
  const { openLightbox } = useUi();
  const [activeTab, setActiveTab] = useState('media');
  const [videoPreview, setVideoPreview] = useState(null);

  const { data, isLoading } = useSWR(
    open && partnerId ? `/api/chat/${partnerId}/profile-media` : null,
    apiGet,
    { revalidateOnFocus: false }
  );

  const partner = data?.partner || initialPartner;
  const stats = data?.stats || {};
  const media = useMemo(() => data?.media || [], [data?.media]);
  const stickers = data?.stickers || [];
  const voice = data?.voice || [];
  const docs = data?.docs || [];
  const links = data?.links || [];
  const pinned = data?.pinned || [];
  const calls = data?.calls || [];
  const events = data?.events || [];

  const photoGallery = useMemo(
    () =>
      media
        .filter((m) => m.media_type === 'image')
        .map((m) => ({ url: getMediaUrl(m.file_path), caption: m.text || undefined })),
    [media]
  );

  if (!open) return null;

  const isOnline =
    partner?.last_seen && Date.now() - new Date(partner.last_seen).getTime() < 2 * 60 * 1000;

  const formatDate = (d) => {
    if (!d) return '';
    return new Date(d).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  };

  const tabs = [
    { id: 'media', label: tr('Media', 'Media'), count: stats.mediaCount ?? media.length, Icon: ImageIcon },
    { id: 'stickers', label: tr('Stickers', 'Stiker'), count: stats.stickersCount ?? stickers.length, Icon: Sparkles },
    { id: 'docs', label: tr('Docs', 'Dokumen'), count: stats.docsCount ?? docs.length, Icon: FileText },
    { id: 'links', label: tr('Links', 'Tautan'), count: stats.linksCount ?? links.length, Icon: Link2 },
    { id: 'voice', label: tr('Voice', 'Suara'), count: stats.audioCount ?? voice.length, Icon: Mic },
    { id: 'pinned', label: tr('Pinned', 'Disematkan'), count: stats.pinnedCount ?? pinned.length, Icon: Pin },
    { id: 'history', label: tr('Calls & Events', 'Panggilan & Event'), count: (stats.callsCount ?? calls.length) + (stats.eventsCount ?? events.length), Icon: Clock }
  ];

  const handleOpenMediaItem = (item) => {
    if (item.media_type === 'video') {
      setVideoPreview(item);
      return;
    }
    const url = getMediaUrl(item.file_path);
    const idx = photoGallery.findIndex((p) => p.url === url);
    openLightbox(photoGallery.length ? photoGallery : [url], idx >= 0 ? idx : 0);
  };

  const handleJump = (msgId) => {
    onClose?.();
    setTimeout(() => onJumpToMessage?.(msgId), 120);
  };

  const mediaTotalShared =
    (stats.mediaCount ?? media.length) +
    (stats.docsCount ?? docs.length) +
    (stats.linksCount ?? links.length);

  return createPortal(
    <div className="fixed inset-0 z-[90] bg-[#09090B] flex justify-center animate-slide-up">
      <div className="flex flex-col w-full max-w-3xl h-[100dvh] bg-[#09090B] md:border-x md:border-white/10 overflow-hidden">
        {/* Top Header */}
        <div className="bg-[#131316] border-b border-white/10 px-3 sm:px-4 pb-3 pt-safe flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="text-white min-w-[38px] min-h-[38px] flex items-center justify-center -ml-1 rounded-full hover:bg-white/10 active:scale-95 transition-all"
            aria-label={tr('Back to chat', 'Kembali ke chat')}
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <h2 className="text-white font-bold text-sm sm:text-base truncate">
            {tr('Contact Info', 'Info Kontak')}
          </h2>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto pb-safe">
          {/* Hero Profile Card */}
          <div className="bg-[#131316] px-6 pt-6 pb-5 flex flex-col items-center text-center border-b border-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                if (partner?.avatar) {
                  openLightbox([{ url: getMediaUrl(partner.avatar), caption: partner.display_name || partner.username }], 0);
                }
              }}
              className={`relative w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-zinc-800 border-2 border-white/15 shadow-xl mb-3 ${
                partner?.avatar ? 'cursor-zoom-in active:scale-95 transition-transform' : ''
              }`}
              aria-label={tr('View profile photo', 'Lihat foto profil')}
            >
              {partner?.avatar ? (
                <img src={getMediaUrl(partner.avatar)} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-3xl font-bold text-white">
                  {(partner?.display_name || partner?.username || '?').charAt(0).toUpperCase()}
                </div>
              )}
              {isOnline && (
                <span className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-emerald-400 border-2 border-[#131316]" />
              )}
            </button>

            <h3 className="text-xl font-bold text-white leading-tight">
              {partner?.display_name || partner?.username}
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              @{partner?.username}
              {partner?.last_seen && (
                <span className={isOnline ? 'text-emerald-400 font-medium' : 'text-zinc-500'}>
                  {' · '}{formatPresence(partner, tr, locale)}
                </span>
              )}
            </p>

            {partner?.bio && (
              <p className="text-xs text-zinc-300 mt-2.5 max-w-md leading-relaxed whitespace-pre-line">
                {partner.bio}
              </p>
            )}

            {partner?.link && (
              <a
                href={/^https?:\/\//i.test(partner.link) ? partner.link : `https://${partner.link}`}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium hover:underline"
                style={{ color: 'var(--color-accent)' }}
              >
                <Globe className="w-3 h-3" />
                {getHostname(partner.link)}
              </a>
            )}

            {/* Quick Action Buttons (WhatsApp style) */}
            <div className="grid grid-cols-4 gap-2 w-full max-w-sm mt-5">
              <button
                type="button"
                onClick={() => {
                  onClose?.();
                  onStartCall?.('audio');
                }}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] active:scale-95 transition-all"
              >
                <Phone className="w-[18px] h-[18px]" style={{ color: 'var(--color-accent)' }} />
                <span className="text-[11px] font-medium text-zinc-200">{tr('Audio', 'Suara')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose?.();
                  onStartCall?.('video');
                }}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] active:scale-95 transition-all"
              >
                <Video className="w-[18px] h-[18px]" style={{ color: 'var(--color-accent)' }} />
                <span className="text-[11px] font-medium text-zinc-200">{tr('Video', 'Video')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose?.();
                  onOpenSearch?.();
                }}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] active:scale-95 transition-all"
              >
                <Search className="w-[18px] h-[18px]" style={{ color: 'var(--color-accent)' }} />
                <span className="text-[11px] font-medium text-zinc-200">{tr('Search', 'Cari')}</span>
              </button>
              <Link
                to={`/profile/${partner?.username || ''}`}
                onClick={onClose}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] active:scale-95 transition-all"
              >
                <UserRound className="w-[18px] h-[18px]" style={{ color: 'var(--color-accent)' }} />
                <span className="text-[11px] font-medium text-zinc-200">{tr('Profile', 'Profil')}</span>
              </Link>
            </div>

            {partner?.join_date && (
              <p className="text-[10px] text-zinc-500 mt-4 tabular-nums">
                {tr(
                  `Joined ${formatDate(partner.join_date)} · ${stats.totalMessages ?? 0} messages together`,
                  `Bergabung ${formatDate(partner.join_date)} · ${stats.totalMessages ?? 0} pesan bersama`
                )}
              </p>
            )}
          </div>

          {/* Media Preview Strip (WhatsApp style) */}
          {media.length > 0 && (
            <div className="bg-[#131316] mt-2 px-4 py-3 border-y border-white/[0.06]">
              <button
                type="button"
                onClick={() => setActiveTab('media')}
                className="w-full flex items-center justify-between text-xs mb-2.5"
              >
                <span className="font-semibold text-zinc-200">
                  {tr('Media, docs and links', 'Media, dokumen, dan tautan')}
                </span>
                <span className="text-zinc-400 inline-flex items-center gap-0.5 tabular-nums">
                  {mediaTotalShared}
                  <ChevronRight className="w-4 h-4" />
                </span>
              </button>
              <div className="grid grid-cols-4 gap-1.5">
                {media.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOpenMediaItem(item)}
                    className="relative aspect-square rounded-lg overflow-hidden bg-zinc-900 border border-white/10 active:scale-95 transition-transform"
                  >
                    {item.media_type === 'video' ? (
                      <>
                        <video src={getMediaUrl(item.file_path)} className="w-full h-full object-cover" muted playsInline preload="metadata" />
                        <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                          <Play className="w-5 h-5 text-white fill-white/80" />
                        </div>
                      </>
                    ) : (
                      <img src={getMediaUrl(item.file_path)} alt="" className="w-full h-full object-cover" loading="lazy" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Category Tabs */}
          <div className="sticky top-0 z-10 bg-[#09090B]/95 backdrop-blur-md border-b border-white/10 mt-2">
            <div className="flex overflow-x-auto no-scrollbar px-2 gap-1">
              {tabs.map(({ id, label, count, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`flex items-center gap-1.5 px-3 py-3 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                      active
                        ? 'text-white'
                        : 'border-transparent text-zinc-400 hover:text-zinc-200'
                    }`}
                    style={active ? { borderColor: 'var(--color-accent)', color: 'var(--color-accent)' } : undefined}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                    {count > 0 && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 text-zinc-300 tabular-nums">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tab Body */}
          <div className="p-4">
            {isLoading && !data ? (
              <div className="py-12 flex justify-center">
                <div className="spinner !w-6 !h-6" />
              </div>
            ) : (
              <>
                {/* MEDIA TAB */}
                {activeTab === 'media' && (
                  media.length === 0 ? (
                    <EmptyState text={tr('No photos or videos shared yet.', 'Belum ada foto atau video di obrolan ini.')} />
                  ) : (
                    <div className="grid grid-cols-3 gap-1.5">
                      {media.map((item) => (
                        <div
                          key={item.id}
                          className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 border border-white/[0.06] group"
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenMediaItem(item)}
                            className="w-full h-full block"
                          >
                            {item.media_type === 'video' ? (
                              <>
                                <video
                                  src={getMediaUrl(item.file_path)}
                                  className="w-full h-full object-cover"
                                  muted
                                  playsInline
                                  preload="metadata"
                                />
                                <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                                  <div className="w-9 h-9 rounded-full bg-black/60 backdrop-blur flex items-center justify-center">
                                    <Play className="w-4 h-4 text-white fill-white" />
                                  </div>
                                </div>
                              </>
                            ) : (
                              <img
                                src={getMediaUrl(item.file_path)}
                                alt={item.text || ''}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                loading="lazy"
                              />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleJump(item.id)}
                            className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/60 text-white/85 hover:text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                            title={tr('Show in chat', 'Lihat di chat')}
                            aria-label={tr('Show in chat', 'Lihat di chat')}
                          >
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {/* STICKERS TAB */}
                {activeTab === 'stickers' && (
                  stickers.length === 0 ? (
                    <EmptyState text={tr('No custom stickers yet. Upload yours in the chat emoji/sticker tray!', 'Belum ada stiker khusus. Upload stiker kalian di menu emoji/stiker chat!')} />
                  ) : (
                    <div className="grid grid-cols-4 gap-2">
                      {stickers.map((st) => (
                        <div
                          key={st.id}
                          className="relative aspect-square rounded-2xl bg-[#131316] border border-white/[0.06] p-2 flex items-center justify-center group"
                        >
                          <button
                            type="button"
                            onClick={() => openLightbox([{ url: getMediaUrl(st.file_path), caption: st.label || tr('Couple Sticker', 'Stiker Kita') }], 0)}
                            className="w-full h-full flex items-center justify-center"
                          >
                            <img
                              src={getMediaUrl(st.file_path)}
                              alt={st.label || 'Sticker'}
                              className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                              loading="lazy"
                            />
                          </button>
                          {st.message_id && (
                            <button
                              type="button"
                              onClick={() => handleJump(st.message_id)}
                              className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white/85 hover:text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                              title={tr('Show in chat', 'Lihat di chat')}
                            >
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )
                )}

                {/* DOCS TAB */}
                {activeTab === 'docs' && (
                  docs.length === 0 ? (
                    <EmptyState text={tr('No documents shared yet.', 'Belum ada dokumen yang dibagikan.')} />
                  ) : (
                    <div className="space-y-2">
                      {docs.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex items-center gap-3 p-3 rounded-2xl bg-[#131316] border border-white/[0.06]"
                        >
                          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-300 flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <a
                              href={getMediaUrl(doc.file_path)}
                              target="_blank"
                              rel="noreferrer"
                              download={doc.name}
                              className="text-xs font-bold text-white hover:underline block truncate"
                            >
                              {doc.name}
                            </a>
                            <p className="text-[10px] text-zinc-400 tabular-nums mt-0.5">
                              {doc.size > 0 ? `${formatSize(doc.size)} · ` : ''}{formatDate(doc.created_at)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleJump(doc.id)}
                            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                            title={tr('Show in chat', 'Lihat di chat')}
                          >
                            <ArrowUpRight className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {/* LINKS TAB */}
                {activeTab === 'links' && (
                  links.length === 0 ? (
                    <EmptyState text={tr('No links or locations shared yet.', 'Belum ada tautan atau lokasi yang dibagikan.')} />
                  ) : (
                    <div className="space-y-2">
                      {links.map((lk, idx) => (
                        <div
                          key={`${lk.id}-${idx}`}
                          className="flex items-center gap-3 p-3 rounded-2xl bg-[#131316] border border-white/[0.06]"
                        >
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            lk.kind === 'location'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-sky-500/15 text-sky-300'
                          }`}>
                            <Link2 className="w-[18px] h-[18px]" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <a
                              href={lk.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-bold text-white hover:underline flex items-center gap-1 truncate"
                            >
                              <span className="truncate">{lk.label || getHostname(lk.url)}</span>
                              <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                            </a>
                            <p className="text-[10px] text-zinc-400 truncate mt-0.5">
                              {getHostname(lk.url)} · {formatDate(lk.created_at)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleJump(lk.id)}
                            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                            title={tr('Show in chat', 'Lihat di chat')}
                          >
                            <ArrowUpRight className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {/* VOICE TAB */}
                {activeTab === 'voice' && (
                  voice.length === 0 ? (
                    <EmptyState text={tr('No voice messages yet.', 'Belum ada pesan suara di obrolan ini.')} />
                  ) : (
                    <div className="space-y-2">
                      {voice.map((vn) => (
                        <div
                          key={vn.id}
                          className="p-3 rounded-2xl bg-[#131316] border border-white/[0.06] space-y-2"
                        >
                          <div className="flex items-center justify-between text-[11px] text-zinc-400">
                            <span className="font-semibold text-zinc-200">
                              {Number(vn.sender_id) === Number(currentUserId)
                                ? tr('You', 'Kamu')
                                : partner?.display_name || partner?.username}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="tabular-nums">{formatDate(vn.created_at)}</span>
                              <button
                                type="button"
                                onClick={() => handleJump(vn.id)}
                                className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white"
                                title={tr('Show in chat', 'Lihat di chat')}
                              >
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <audio src={getMediaUrl(vn.file_path)} controls className="w-full h-9" preload="none" />
                        </div>
                      ))}
                    </div>
                  )
                )}

                {/* PINNED TAB */}
                {activeTab === 'pinned' && (
                  pinned.length === 0 ? (
                    <EmptyState text={tr('No pinned messages yet.', 'Belum ada pesan yang disematkan.')} />
                  ) : (
                    <div className="space-y-2">
                      {pinned.map((pm) => (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => handleJump(pm.id)}
                          className="w-full text-left p-3 rounded-2xl bg-[#131316] hover:bg-white/[0.06] border border-white/[0.06] flex items-start gap-3 transition-colors"
                        >
                          <Pin className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--color-accent)' }} />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-zinc-100 line-clamp-2">
                              {pm.text || (pm.media_type === 'image' ? tr('📷 Photo', '📷 Foto') : pm.media_type === 'video' ? tr('🎥 Video', '🎥 Video') : tr('🎤 Voice note', '🎤 Pesan suara'))}
                            </p>
                            <p className="text-[10px] text-zinc-500 mt-1 tabular-nums">
                              {Number(pm.sender_id) === Number(currentUserId)
                                ? tr('You', 'Kamu')
                                : partner?.display_name || partner?.username}
                              {' · '}{formatDate(pm.created_at)}
                            </p>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
                        </button>
                      ))}
                    </div>
                  )
                )}

                {/* CALLS & EVENTS HISTORY TAB */}
                {activeTab === 'history' && (
                  calls.length === 0 && events.length === 0 ? (
                    <EmptyState text={tr('No calls or events yet.', 'Belum ada riwayat panggilan atau event.')} />
                  ) : (
                    <div className="space-y-4">
                      {events.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                            {tr('Events from Chat', 'Event dari Chat')}
                          </h4>
                          {events.map((ev) => (
                            <div
                              key={ev.id}
                              className="flex items-center gap-3 p-3 rounded-2xl bg-rose-500/10 border border-rose-400/20"
                            >
                              <CalendarDays className="w-[18px] h-[18px] text-rose-300 shrink-0" />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-white truncate">{ev.meta_json?.title || 'Event'}</p>
                                <p className="text-[10px] text-zinc-300 tabular-nums">{ev.meta_json?.event_date}</p>
                              </div>
                              <Link
                                to="/wedding"
                                onClick={onClose}
                                className="text-[10px] font-bold text-rose-300 hover:underline shrink-0"
                              >
                                {tr('Calendar', 'Kalender')}
                              </Link>
                            </div>
                          ))}
                        </div>
                      )}

                      {calls.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                            {tr('Call History', 'Riwayat Panggilan')}
                          </h4>
                          {calls.map((c) => {
                            const m = c.meta_json || {};
                            const isVideo = m.call_type === 'video';
                            const dur = formatCallDuration(Number(m.duration_sec || 0));
                            const st = m.call_status || 'ended';
                            const statusText =
                              st === 'missed'
                                ? tr('Missed', 'Tak terjawab')
                                : st === 'declined'
                                ? tr('Declined', 'Ditolak')
                                : dur
                                ? `${tr('Ended', 'Selesai')} · ${dur}`
                                : tr('Ended', 'Selesai');
                            return (
                              <div
                                key={c.id}
                                className="flex items-center gap-3 p-3 rounded-2xl bg-[#131316] border border-white/[0.06]"
                              >
                                <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                                  st === 'missed' || st === 'declined'
                                    ? 'bg-rose-500/15 text-rose-300'
                                    : 'bg-emerald-500/15 text-emerald-300'
                                }`}>
                                  {isVideo ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-bold text-white">
                                    {isVideo ? tr('Video Call', 'Panggilan Video') : tr('Voice Call', 'Panggilan Suara')}
                                  </p>
                                  <p className="text-[10px] text-zinc-400 tabular-nums">
                                    {statusText} · {formatDate(c.created_at)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose?.();
                                    onStartCall?.(isVideo ? 'video' : 'audio');
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white shrink-0"
                                >
                                  {tr('Call', 'Telepon')}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Simple inline video lightbox */}
      {videoPreview && (
        <div
          className="fixed inset-0 z-[100] bg-black/95 flex flex-col items-center justify-center p-4"
          onClick={() => setVideoPreview(null)}
        >
          <video
            src={getMediaUrl(videoPreview.file_path)}
            controls
            autoPlay
            playsInline
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[80vh] rounded-2xl"
          />
          <button
            type="button"
            onClick={() => setVideoPreview(null)}
            className="mt-4 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-xs font-semibold text-white"
          >
            {tr('Close', 'Tutup')}
          </button>
        </div>
      )}
    </div>,
    document.body
  );
}

function EmptyState({ text }) {
  return (
    <div className="py-12 text-center">
      <p className="text-xs text-zinc-500">{text}</p>
    </div>
  );
}
