import { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  Search,
  Pin,
  Reply,
  Trash2,
  X,
  Paperclip,
  Send,
  Mic,
  ArrowDown,
  Phone,
  Video,
  Smile,
  Camera,
  CalendarPlus
} from 'lucide-react';
import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { usePageVisible } from '../hooks/usePageVisible';
import { getMediaUrl } from '../utils/media';
import { compressImage } from '../hooks/useImageCompress';
import { useUi } from '../components/UiProvider';
import { useCall } from '../hooks/useCall';
import { useLanguage } from '../i18n';
import VoiceRecorder from '../components/VoiceRecorder';
import {
  ChatAttachmentSheet,
  ChatEmojiPicker,
  RichMessageBubble,
  ChatActionModal
} from '../components/ChatExtras';
import ChatPartnerProfileModal from '../components/ChatPartnerProfileModal';
import useSWR, { useSWRConfig } from 'swr';

const QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🔥'];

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

export default function ChatRoom() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const { toast, confirm, openLightbox } = useUi();
  const { startCall } = useCall();
  const { t, tr, locale } = useLanguage();
  const { mutate: globalMutate } = useSWRConfig();

  const [otherUser, setOtherUser] = useState(null);
  const [inputText, setInputText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [sending, setSending] = useState(false);

  // Advanced Chat states
  const [replyTo, setReplyTo] = useState(null);
  const [selectedMsgId, setSelectedMsgId] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [pinnedIdx, setPinnedIdx] = useState(0);
  const [showScrollDown, setShowScrollDown] = useState(false);

  // Media preview modal state
  const [pendingMedia, setPendingMedia] = useState(null); // { file, previewUrl, isVideo, caption }
  const [attachOpen, setAttachOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [actionModal, setActionModal] = useState(null);
  const [partnerProfileOpen, setPartnerProfileOpen] = useState(false);

  const scrollContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const docInputRef = useRef(null);
  const inputRef = useRef(null);
  const lastTypingSentRef = useRef(0);
  const prevLastMsgIdRef = useRef(null);
  const initialScrolledRef = useRef(false);

  // Debounce search query
  useEffect(() => {
    const t = setTimeout(() => setSearchQuery(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Fetch fallback partner info from chat list
  useEffect(() => {
    apiGet('/api/chat')
      .then((res) => {
        const u = res.chats?.find((c) => c.id === parseInt(id, 10));
        if (u) setOtherUser(u);
      })
      .catch(console.error);
  }, [id]);

  // Reset scroll tracking when switching chats
  useEffect(() => {
    initialScrolledRef.current = false;
    prevLastMsgIdRef.current = null;
    setReplyTo(null);
    setSelectedMsgId(null);
  }, [id]);

  const swrKey = searchQuery
    ? `/api/chat/${id}?q=${encodeURIComponent(searchQuery)}`
    : `/api/chat/${id}`;

  const isVisible = usePageVisible();
  const { data, mutate } = useSWR(swrKey, apiGet, {
    refreshInterval: searchQuery || !isVisible ? 0 : 3000,
    revalidateOnFocus: true
  });

  const messages = data?.messages || [];
  const pinnedMessages = data?.pinned || [];
  const partnerInfo = data?.partner || otherUser;
  const partnerOnline =
    partnerInfo?.last_seen && Date.now() - new Date(partnerInfo.last_seen).getTime() < 2 * 60 * 1000;

  // All chat images for Lightbox gallery
  const chatImages = useMemo(
    () =>
      messages
        .filter((m) => !m.is_deleted && m.media_type === 'image' && m.file_path && !m.reply_to_story_url)
        .map((m) => ({ url: getMediaUrl(m.file_path), caption: m.text || undefined })),
    [messages]
  );

  // Smart auto-scroll on initial load & new messages
  useEffect(() => {
    if (searchQuery) return;
    if (messages.length === 0) return;

    const lastMsg = messages[messages.length - 1];
    const lastId = lastMsg?.id;

    if (!initialScrolledRef.current) {
      initialScrolledRef.current = true;
      prevLastMsgIdRef.current = lastId;
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      }, 60);
      return;
    }

    if (lastId && lastId !== prevLastMsgIdRef.current) {
      prevLastMsgIdRef.current = lastId;
      const el = scrollContainerRef.current;
      const distFromBottom = el ? el.scrollHeight - el.scrollTop - el.clientHeight : 0;
      const isMyNewMsg = currentUser?.id && lastMsg.sender_id === currentUser.id;
      if (isMyNewMsg || distFromBottom < 240) {
        setTimeout(() => {
          messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 60);
      }
    }
  }, [messages, currentUser?.id, searchQuery]);

  // Mark as read when unread messages from partner arrive
  useEffect(() => {
    if (messages.length > 0 && !searchQuery) {
      const hasUnreadFromOther = messages.some(
        (m) => m.sender_id === parseInt(id, 10) && !m.is_read
      );
      if (hasUnreadFromOther) {
        apiPut(`/api/chat/${id}/read`)
          .then(() => globalMutate('/api/chat'))
          .catch(console.error);
      }
    }
  }, [messages, id, globalMutate, searchQuery]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(distFromBottom > 300);
  };

  const handleInputChange = (e) => {
    setInputText(e.target.value);
    const now = Date.now();
    if (e.target.value.trim() && now - lastTypingSentRef.current > 2500) {
      lastTypingSentRef.current = now;
      apiPost(`/api/chat/${id}/typing`, {}).catch(() => {});
    }
  };

  const handleSendText = async (e) => {
    e?.preventDefault();
    if (!inputText.trim() || sending) return;

    setSending(true);
    try {
      const payload = { text: inputText.trim() };
      if (replyTo) payload.reply_to_message_id = replyTo.id;
      const res = await apiPost(`/api/chat/${id}`, payload);
      mutate((prev) => ({ ...prev, messages: [...(prev?.messages || []), res.message] }), false);
      setInputText('');
      setReplyTo(null);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      toast.error(err.message || tr('Failed to send message', 'Gagal mengirim pesan'));
    } finally {
      setSending(false);
    }
  };

  const handleMediaPicked = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (e.target) e.target.value = '';
    const previewUrl = URL.createObjectURL(file);
    setPendingMedia({
      file,
      previewUrl,
      isVideo: file.type.startsWith('video'),
      caption: ''
    });
  };

  const closePendingMedia = () => {
    if (pendingMedia?.previewUrl) URL.revokeObjectURL(pendingMedia.previewUrl);
    setPendingMedia(null);
  };

  const handleConfirmSendMedia = async (e) => {
    e?.preventDefault();
    if (!pendingMedia || sending) return;

    setSending(true);
    try {
      const formData = new FormData();
      formData.append('media_type', pendingMedia.isVideo ? 'video' : 'image');
      const finalFile = pendingMedia.isVideo
        ? pendingMedia.file
        : await compressImage(pendingMedia.file);
      formData.append('media', finalFile);
      if (pendingMedia.caption.trim()) {
        formData.append('text', pendingMedia.caption.trim());
      }
      if (replyTo) {
        formData.append('reply_to_message_id', String(replyTo.id));
      }

      const res = await apiPost(`/api/chat/${id}`, formData);
      mutate((prev) => ({ ...prev, messages: [...(prev?.messages || []), res.message] }), false);
      closePendingMedia();
      setReplyTo(null);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      toast.error(err.message || tr('Failed to send media', 'Gagal mengirim media'));
    } finally {
      setSending(false);
    }
  };

  const handleSendAudio = async (audioFile) => {
    setSending(true);
    setIsRecording(false);
    try {
      const formData = new FormData();
      formData.append('media_type', 'audio');
      formData.append('media', audioFile);
      if (replyTo) formData.append('reply_to_message_id', String(replyTo.id));

      const res = await apiPost(`/api/chat/${id}`, formData);
      mutate((prev) => ({ ...prev, messages: [...(prev?.messages || []), res.message] }), false);
      setReplyTo(null);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      toast.error(err.message || tr('Failed to send voice message', 'Gagal mengirim pesan suara'));
    } finally {
      setSending(false);
    }
  };

  const handleReact = async (messageId, emoji) => {
    setSelectedMsgId(null);
    try {
      const res = await apiPatch(`/api/chat/messages/${messageId}/react`, { emoji });
      mutate(
        (prev) => ({
          ...prev,
          messages: (prev?.messages || []).map((m) =>
            m.id === messageId ? { ...m, reactions: res.reactions } : m
          )
        }),
        false
      );
    } catch (err) {
      toast.error(err.message || tr('Failed to react', 'Gagal memberi reaksi'));
    }
  };

  const handlePin = async (messageId) => {
    setSelectedMsgId(null);
    try {
      const res = await apiPatch(`/api/chat/messages/${messageId}/pin`, {});
      toast.success(res.is_pinned ? tr('Message pinned', 'Pesan disematkan') : tr('Message unpinned', 'Sematkan dilepas'));
      mutate();
    } catch (err) {
      toast.error(err.message || tr('Failed to pin message', 'Gagal menyematkan pesan'));
    }
  };

  const handleUnsend = async (messageId) => {
    setSelectedMsgId(null);
    const ok = await confirm({
      title: tr('Unsend this message?', 'Tarik pesan ini?'),
      message: tr('This message will be removed for both of you.', 'Pesan ini akan dihapus untuk kalian berdua.'),
      confirmText: tr('Unsend', 'Tarik Pesan'),
      danger: true
    });
    if (!ok) return;

    try {
      await apiDelete(`/api/chat/messages/${messageId}`);
      mutate(
        (prev) => ({
          ...prev,
          messages: (prev?.messages || []).map((m) =>
            m.id === messageId
              ? { ...m, is_deleted: 1, text: null, file_path: null, media_type: 'text', is_pinned: 0 }
              : m
          ),
          pinned: (prev?.pinned || []).filter((p) => p.id !== messageId)
        }),
        false
      );
      toast.success(tr('Message unsent', 'Pesan ditarik'));
    } catch (err) {
      toast.error(err.message || tr('Failed to unsend message', 'Gagal menarik pesan'));
    }
  };

  const handleSendRich = async (kind, payload) => {
    setSending(true);
    try {
      const res = await apiPost(`/api/chat/${id}/rich`, { kind, payload });
      mutate((prev) => ({ ...prev, messages: [...(prev?.messages || []), res.message] }), false);
      if (kind === 'event') {
        toast.success(tr('Event sent & saved to Calendar!', 'Event terkirim & otomatis tercatat di Kalender!'));
      }
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      return res.message;
    } catch (err) {
      toast.error(err.message || tr('Failed to send message', 'Gagal mengirim pesan'));
      return null;
    } finally {
      setSending(false);
    }
  };

  const handleSendDocument = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSending(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiPost(`/api/chat/${id}/document`, fd);
      mutate((prev) => ({ ...prev, messages: [...(prev?.messages || []), res.message] }), false);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      toast.error(err.message || tr('Failed to send document', 'Gagal mengirim dokumen'));
    } finally {
      setSending(false);
    }
  };

  const handleVotePoll = async (messageId, optionIndex) => {
    try {
      const res = await apiPost(`/api/chat/messages/${messageId}/vote`, { optionIndex });
      mutate(
        (prev) => ({
          ...prev,
          messages: (prev?.messages || []).map((m) =>
            m.id === messageId ? { ...m, meta_json: res.meta_json } : m
          )
        }),
        false
      );
    } catch (err) {
      toast.error(err.message || tr('Could not record vote', 'Gagal menyimpan suara'));
    }
  };

  const handleSaveToCalendar = async (messageId, payload) => {
    setSending(true);
    try {
      await apiPost(`/api/chat/messages/${messageId}/save-to-calendar`, payload);
      toast.success(tr('Saved to Shared Calendar!', 'Berhasil dicatat ke Kalender Bersama!'));
    } catch (err) {
      toast.error(err.message || tr('Could not save to calendar', 'Gagal menyimpan ke kalender'));
    } finally {
      setSending(false);
    }
  };

  const handleStartCall = async (callType) => {
    if (!partnerInfo?.id) return;
    const msg = await startCall(partnerInfo, callType);
    if (msg) {
      mutate((prev) => ({ ...prev, messages: [...(prev?.messages || []), msg] }), false);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  };

  const handleAttachSelect = (itemId) => {
    if (itemId === 'gallery') return fileInputRef.current?.click();
    if (itemId === 'camera') return cameraInputRef.current?.click();
    if (itemId === 'document') return docInputRef.current?.click();
    setActionModal({ type: itemId });
  };

  const scrollToMessage = (messageId) => {
    const el = document.getElementById(`chat-msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-white/40', 'rounded-2xl');
      setTimeout(() => el.classList.remove('ring-2', 'ring-white/40', 'rounded-2xl'), 1400);
    }
  };

  const formatTime = (dateStr) => {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  const getMessageDateDivider = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    if (date.toDateString() === now.toDateString()) return tr('Today', 'Hari Ini');
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) return tr('Yesterday', 'Kemarin');
    const diffDays = Math.floor((now - date) / (1000 * 60 * 60 * 24));
    if (diffDays < 7 && diffDays > 0) {
      return date.toLocaleDateString(locale, { weekday: 'long' });
    }
    return date.toLocaleDateString(locale, {
      day: 'numeric',
      month: 'long',
      year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric'
    });
  };

  const activePinned = pinnedMessages[pinnedIdx % Math.max(1, pinnedMessages.length)];

  return (
    <div className="h-[100dvh] bg-[#09090B] fixed inset-0 z-50 flex justify-center animate-slide-up">
      <div className="flex flex-col h-full w-full max-w-3xl bg-[#09090B] md:border-x md:border-white/10 shadow-2xl relative">
        {/* Header (solid opaque for iOS 26/27 PWA clarity & hit-testing) */}
        <div className="bg-[#131316] border-b border-white/10 px-3 sm:px-4 pb-3 pt-safe flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="text-white min-w-[38px] min-h-[38px] flex items-center justify-center -ml-1 rounded-full hover:bg-white/10 active:scale-95 transition-all"
              aria-label={tr('Back', 'Kembali')}
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            {partnerInfo && (
              <button
                type="button"
                onClick={() => setPartnerProfileOpen(true)}
                className="flex items-center gap-3 min-w-0 flex-1 text-left rounded-xl px-1.5 py-1 -my-1 hover:bg-white/[0.06] active:scale-[0.98] transition-all"
                aria-label={tr('Open partner profile & shared media', 'Buka profil pasangan & media bersama')}
              >
                <div className="relative shrink-0">
                  <div className="w-10 h-10 rounded-full overflow-hidden bg-zinc-800 border border-white/10">
                    {partnerInfo.avatar ? (
                      <img src={getMediaUrl(partnerInfo.avatar)} className="w-full h-full object-cover" alt="" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-white font-bold">
                        {partnerInfo.username?.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  {partnerOnline && (
                    <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#131316]" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="text-white font-bold text-sm sm:text-base truncate leading-tight">
                    {partnerInfo.display_name || partnerInfo.username}
                  </h2>
                  <p
                    className={`text-[11px] truncate ${
                      partnerInfo.is_typing
                        ? 'font-semibold animate-pulse'
                        : partnerOnline
                        ? 'text-emerald-400 font-medium'
                        : 'text-zinc-400'
                    }`}
                    style={partnerInfo.is_typing ? { color: 'var(--color-accent)' } : undefined}
                  >
                    {formatPresence(partnerInfo, tr, locale)}
                  </p>
                </div>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleStartCall('video')}
              disabled={sending}
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-50"
              title={tr('Video Call', 'Panggilan Video')}
              aria-label={tr('Video Call', 'Panggilan Video')}
            >
              <Video className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => handleStartCall('audio')}
              disabled={sending}
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-50"
              title={tr('Voice Call', 'Panggilan Suara')}
              aria-label={tr('Voice Call', 'Panggilan Suara')}
            >
              <Phone className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSearchOpen((v) => !v);
                if (searchOpen) {
                  setSearchInput('');
                  setSearchQuery('');
                }
              }}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                searchOpen ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white hover:bg-white/10'
              }`}
              aria-label={tr('Search messages', 'Cari pesan')}
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Bar */}
        {searchOpen && (
          <div className="px-4 py-2.5 bg-[#131316] border-b border-white/10 flex items-center gap-2 animate-fade-in">
            <Search className="w-4 h-4 text-zinc-500 shrink-0" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={tr('Search messages in this chat...', 'Cari pesan dalam obrolan ini...')}
              className="flex-1 bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none"
              autoFocus
            />
            {searchQuery && (
              <span className="text-[11px] text-zinc-400 shrink-0">
                {tr(`${messages.length} found`, `${messages.length} ditemukan`)}
              </span>
            )}
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSearchQuery('');
                }}
                className="text-zinc-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Pinned Message Bar */}
        {activePinned && !searchQuery && (
          <div
            onClick={() => {
              scrollToMessage(activePinned.id);
              if (pinnedMessages.length > 1) {
                setPinnedIdx((i) => (i + 1) % pinnedMessages.length);
              }
            }}
            className="px-4 py-2 bg-[#16161b] border-b border-white/10 flex items-center gap-2.5 cursor-pointer hover:bg-white/[0.04] transition-colors"
          >
            <Pin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--color-accent)' }} />
            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                {tr('Pinned Message', 'Pesan Disematkan')} {pinnedMessages.length > 1 ? `(${(pinnedIdx % pinnedMessages.length) + 1}/${pinnedMessages.length})` : ''}
              </p>
              <p className="text-xs text-zinc-200 truncate">
                {activePinned.text ||
                  (activePinned.media_type === 'image'
                    ? tr('📷 Photo', '📷 Foto')
                    : activePinned.media_type === 'video'
                    ? tr('🎥 Video', '🎥 Video')
                    : tr('🎤 Voice Message', '🎤 Pesan Suara'))}
              </p>
            </div>
          </div>
        )}

        {/* Messages */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          onClick={() => setSelectedMsgId(null)}
          className="flex-1 overflow-y-auto p-4 space-y-2"
        >
          {searchQuery && messages.length === 0 && (
            <div className="text-center py-12 text-sm text-zinc-500">
              {tr(`No messages matching "${searchQuery}"`, `Tidak ada pesan yang cocok dengan "${searchQuery}"`)}
            </div>
          )}

          {messages.map((msg, idx) => {
            const isMe = currentUser?.id ? msg.sender_id === currentUser.id : false;
            const prevMsg = idx > 0 ? messages[idx - 1] : null;
            const currentDate = new Date(msg.created_at).toDateString();
            const prevDate = prevMsg ? new Date(prevMsg.created_at).toDateString() : null;
            const showDateDivider = currentDate !== prevDate;
            const isSelected = selectedMsgId === msg.id;
            const isDeleted = Boolean(msg.is_deleted);

            // Group reactions by emoji (backend returns { "❤️": [userId1, ...] })
            const reactionGroups = {};
            if (msg.reactions && typeof msg.reactions === 'object' && !Array.isArray(msg.reactions)) {
              for (const [emoji, userIds] of Object.entries(msg.reactions)) {
                if (Array.isArray(userIds) && userIds.length > 0) {
                  reactionGroups[emoji] = {
                    count: userIds.length,
                    mine: currentUser?.id ? userIds.includes(currentUser.id) : false
                  };
                }
              }
            } else if (Array.isArray(msg.reactions)) {
              for (const r of msg.reactions) {
                if (!reactionGroups[r.emoji]) reactionGroups[r.emoji] = { count: 0, mine: false };
                reactionGroups[r.emoji].count += 1;
                if (currentUser?.id && r.user_id === currentUser.id) reactionGroups[r.emoji].mine = true;
              }
            }
            const reactionEntries = Object.entries(reactionGroups);

            return (
              <div key={msg.id || idx} id={`chat-msg-${msg.id}`} className="transition-all">
                {showDateDivider && (
                  <div className="flex justify-center my-3 sticky top-2 z-10 select-none">
                    <span className="bg-[#1c1e24]/90 backdrop-blur-md text-zinc-300 text-[11px] font-semibold px-3.5 py-1 rounded-lg border border-white/10 shadow-sm tracking-wide">
                      {getMessageDateDivider(msg.created_at)}
                    </span>
                  </div>
                )}

                <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} my-1 relative`}>
                  {/* Action toolbar when message is tapped */}
                  {isSelected && !isDeleted && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className={`mb-1.5 flex items-center gap-1 px-2 py-1.5 rounded-2xl bg-[#1C1C22] border border-white/15 shadow-2xl z-20 animate-scale-in ${
                        isMe ? 'origin-bottom-right' : 'origin-bottom-left'
                      }`}
                    >
                      {QUICK_REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleReact(msg.id, emoji)}
                          className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-base transition-transform active:scale-125"
                        >
                          {emoji}
                        </button>
                      ))}
                      <div className="w-px h-5 bg-white/10 mx-0.5" />
                      <button
                        type="button"
                        onClick={() => {
                          setReplyTo(msg);
                          setSelectedMsgId(null);
                          inputRef.current?.focus();
                        }}
                        className="p-1.5 rounded-full hover:bg-white/10 text-zinc-300 hover:text-white"
                        title={tr('Reply', 'Balas')}
                      >
                        <Reply className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePin(msg.id)}
                        className={`p-1.5 rounded-full hover:bg-white/10 ${
                          msg.is_pinned ? 'text-amber-400' : 'text-zinc-300 hover:text-white'
                        }`}
                        title={msg.is_pinned ? tr('Unpin', 'Lepas Sematan') : tr('Pin', 'Sematkan')}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMsgId(null);
                          setActionModal({
                            type: 'save_calendar',
                            messageId: msg.id,
                            presetTitle: (msg.text || tr('Note from Chat', 'Catatan dari Chat')).slice(0, 80),
                            presetContent: msg.text || '',
                            presetDate: msg.created_at ? new Date(msg.created_at).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
                            presetCategory: 'reflection'
                          });
                        }}
                        className="p-1.5 rounded-full hover:bg-white/10 text-pink-300 hover:text-pink-200"
                        title={tr('Save to Calendar', 'Catat ke Kalender')}
                      >
                        <CalendarPlus className="w-4 h-4" />
                      </button>
                      {isMe && (
                        <button
                          type="button"
                          onClick={() => handleUnsend(msg.id)}
                          className="p-1.5 rounded-full hover:bg-red-500/15 text-red-400"
                          title={tr('Unsend', 'Tarik Pesan')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Message Bubble */}
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isDeleted) setSelectedMsgId((prev) => (prev === msg.id ? null : msg.id));
                    }}
                    className={`max-w-[82%] sm:max-w-[70%] cursor-pointer transition-opacity ${
                      !isDeleted && msg.msg_kind === 'sticker'
                        ? 'bg-transparent p-0 shadow-none'
                        : `rounded-2xl px-3.5 py-2 shadow-sm ${
                            isDeleted
                              ? 'bg-white/[0.04] border border-white/10 text-zinc-500 italic'
                              : isMe
                              ? 'text-[#09090b] rounded-tr-sm'
                              : 'bg-[#1c1c22] text-zinc-100 rounded-tl-sm border border-white/[0.08]'
                          }`
                    }`}
                    style={!isDeleted && msg.msg_kind !== 'sticker' && isMe ? { background: 'var(--color-accent)' } : undefined}
                  >
                    {isDeleted ? (
                      <div className="flex items-center gap-2 text-xs">
                        <span>{tr('This message was unsent', 'Pesan ini telah ditarik')}</span>
                        <span className="text-[10px] opacity-60">{formatTime(msg.created_at)}</span>
                      </div>
                    ) : (
                      <>
                        {/* Quoted Reply Preview */}
                        {msg.reply_to_message_id && (
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              scrollToMessage(msg.reply_to_message_id);
                            }}
                            className={`mb-2 px-2.5 py-1.5 rounded-xl border-l-2 text-xs cursor-pointer ${
                              isMe
                                ? 'bg-black/15 border-black/40 text-black/80'
                                : 'bg-white/5 border-white/40 text-zinc-300'
                            }`}
                          >
                            <p className="font-bold text-[10px] opacity-80">
                              {msg.reply_sender_id === currentUser?.id
                                ? tr('You', 'Kamu')
                                : partnerInfo?.display_name || partnerInfo?.username || tr('Partner', 'Pasangan')}
                            </p>
                            <p className="truncate">
                              {msg.reply_is_deleted
                                ? tr('Message unsent', 'Pesan ditarik')
                                : msg.reply_text ||
                                  (msg.reply_media_type === 'image'
                                    ? tr('📷 Photo', '📷 Foto')
                                    : msg.reply_media_type === 'video'
                                    ? tr('🎥 Video', '🎥 Video')
                                    : tr('🎤 Voice Message', '🎤 Pesan Suara'))}
                            </p>
                          </div>
                        )}

                        {/* Story Reply Context */}
                        {msg.reply_to_story_url && (
                          <div className="mb-2 flex flex-col w-48 rounded-xl overflow-hidden bg-black/20 border border-white/10">
                            <div className="p-1.5 text-[10px] font-bold opacity-75 uppercase tracking-wider text-center bg-black/40 text-white">
                              {isMe ? tr('Replied to their story', 'Membalas cerita pasangan') : tr('Replied to your story', 'Membalas ceritamu')}
                            </div>
                            <div className="w-full aspect-[9/16] bg-black">
                              {msg.reply_to_story_type === 'video' ? (
                                <video
                                  src={getMediaUrl(msg.reply_to_story_url)}
                                  className="w-full h-full object-cover"
                                  muted
                                  loop
                                  playsInline
                                  autoPlay
                                />
                              ) : (
                                <img
                                  src={getMediaUrl(msg.reply_to_story_url)}
                                  className="w-full h-full object-cover"
                                  alt="Story"
                                />
                              )}
                            </div>
                          </div>
                        )}

                        {/* Rich WhatsApp-style card (location, contact, document, poll, event, call) */}
                        {msg.msg_kind && msg.msg_kind !== 'text' && (
                          <RichMessageBubble
                            msg={msg}
                            isMe={isMe}
                            currentUserId={currentUser?.id}
                            onVote={handleVotePoll}
                            onCallBack={(type) => handleStartCall(type)}
                          />
                        )}

                        {/* Media */}
                        {msg.media_type === 'image' && !msg.reply_to_story_url && (
                          <img
                            src={getMediaUrl(msg.file_path)}
                            alt="Attached"
                            onClick={(e) => {
                              e.stopPropagation();
                              const url = getMediaUrl(msg.file_path);
                              const idxInGallery = chatImages.findIndex((img) => img.url === url);
                              openLightbox(
                                chatImages.length ? chatImages : [url],
                                idxInGallery >= 0 ? idxInGallery : 0
                              );
                            }}
                            className="rounded-xl mb-1.5 max-w-full max-h-[360px] object-cover cursor-zoom-in"
                          />
                        )}
                        {msg.media_type === 'video' && !msg.reply_to_story_url && (
                          <video
                            src={getMediaUrl(msg.file_path)}
                            controls
                            playsInline
                            onClick={(e) => e.stopPropagation()}
                            className="rounded-xl mb-1.5 max-w-full max-h-[300px]"
                          />
                        )}
                        {msg.media_type === 'audio' && (
                          <audio
                            src={getMediaUrl(msg.file_path)}
                            controls
                            onClick={(e) => e.stopPropagation()}
                            className="mb-1.5 max-w-[220px]"
                          />
                        )}

                        {/* Text & timestamp */}
                        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-0.5">
                          {msg.text && (!msg.msg_kind || msg.msg_kind === 'text') && (
                            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed flex-1 mr-1">
                              {msg.text}
                            </p>
                          )}

                          <div
                            className={`flex items-center gap-1 text-[10px] select-none ml-auto shrink-0 ${
                              msg.msg_kind === 'sticker'
                                ? 'px-2 py-0.5 rounded-full bg-black/50 text-zinc-300 mt-1'
                                : isMe
                                ? 'text-black/60'
                                : 'text-zinc-400'
                            }`}
                          >
                            {Boolean(msg.is_pinned) && <Pin className="w-2.5 h-2.5" />}
                            <span>{formatTime(msg.created_at)}</span>
                            {isMe && (
                              <span
                                className={`font-bold tracking-tighter text-[11px] ${
                                  msg.is_read
                                    ? 'text-[#0284c7]'
                                    : msg.msg_kind === 'sticker'
                                    ? 'text-zinc-400'
                                    : 'text-black/40'
                                }`}
                                title={msg.is_read ? tr('Read', 'Dibaca') : tr('Sent', 'Terkirim')}
                              >
                                {msg.is_read ? '✔✔' : '✔'}
                              </span>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Reactions Pill Strip */}
                  {reactionEntries.length > 0 && !isDeleted && (
                    <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                      {reactionEntries.map(([emoji, info]) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleReact(msg.id, emoji);
                          }}
                          className={`px-2 py-0.5 rounded-full text-xs flex items-center gap-1 border transition-colors ${
                            info.mine
                              ? 'bg-white/15 border-white/30 text-white'
                              : 'bg-[#18181c] border-white/10 text-zinc-300 hover:bg-white/10'
                          }`}
                        >
                          <span>{emoji}</span>
                          {info.count > 1 && <span className="text-[10px] font-bold">{info.count}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        {/* Scroll to bottom FAB */}
        {showScrollDown && (
          <button
            type="button"
            onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })}
            className="absolute right-4 bottom-24 z-20 w-10 h-10 rounded-full bg-[#1C1C22] border border-white/15 text-white shadow-xl flex items-center justify-center hover:bg-white/15 transition-all"
            aria-label={tr('Scroll to latest message', 'Ke pesan terbaru')}
          >
            <ArrowDown className="w-4 h-4" />
          </button>
        )}

        {/* Reply Preview Strip */}
        {replyTo && (
          <div className="px-4 py-2 bg-[#16161b] border-t border-white/10 flex items-center justify-between gap-3 animate-fade-in">
            <div className="flex items-center gap-2.5 min-w-0 border-l-2 pl-2.5" style={{ borderColor: 'var(--color-accent)' }}>
              <div className="min-w-0">
                <p className="text-[11px] font-bold" style={{ color: 'var(--color-accent)' }}>
                  {tr(
                    `Replying to ${replyTo.sender_id === currentUser?.id ? 'yourself' : partnerInfo?.display_name || partnerInfo?.username}`,
                    `Membalas ${replyTo.sender_id === currentUser?.id ? 'diri sendiri' : partnerInfo?.display_name || partnerInfo?.username}`
                  )}
                </p>
                <p className="text-xs text-zinc-300 truncate">
                  {replyTo.text ||
                    (replyTo.media_type === 'image'
                      ? tr('📷 Photo', '📷 Foto')
                      : replyTo.media_type === 'video'
                      ? tr('🎥 Video', '🎥 Video')
                      : tr('🎤 Voice Message', '🎤 Pesan Suara'))}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10"
              aria-label={tr('Cancel reply', 'Batal membalas')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Quick Emoji & Custom Stickers Picker + WhatsApp-style Attachment Sheet */}
        <ChatEmojiPicker
          open={emojiOpen}
          onPick={(em) => {
            setInputText((prev) => prev + em);
            inputRef.current?.focus();
          }}
          onPickSticker={(st) => {
            handleSendRich('sticker', {
              sticker_id: st.id,
              file_path: st.file_path,
              label: st.label || ''
            });
          }}
          onClose={() => setEmojiOpen(false)}
        />
        <ChatAttachmentSheet
          open={attachOpen}
          onClose={() => setAttachOpen(false)}
          onSelect={handleAttachSelect}
        />

        {/* Input Area */}
        <div className="bg-[#131316] border-t border-white/10 p-2 sm:p-4 pb-safe">
          {isRecording ? (
            <div className="flex items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => setIsRecording(false)}
                className="p-3 text-red-500 hover:bg-white/5 rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="flex-1">
                <VoiceRecorder onRecordingComplete={handleSendAudio} />
              </div>
            </div>
          ) : (
            <form onSubmit={handleSendText} className="flex items-end gap-1.5 sm:gap-2">
              <div className="flex-1 flex items-center bg-[#1c1c22] border border-white/[0.08] rounded-full px-2 py-1 focus-within:border-white/25 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setAttachOpen(false);
                    setEmojiOpen((v) => !v);
                  }}
                  className={`p-2 rounded-full transition-colors shrink-0 ${
                    emojiOpen ? 'text-pink-300 bg-white/10' : 'text-zinc-400 hover:text-white'
                  }`}
                  aria-label={tr('Emoji', 'Emoji')}
                >
                  <Smile className="w-5 h-5" />
                </button>

                <input
                  ref={inputRef}
                  type="text"
                  value={inputText}
                  onChange={handleInputChange}
                  onFocus={() => {
                    setAttachOpen(false);
                  }}
                  placeholder={tr('Type a message...', 'Tulis pesan...')}
                  className="flex-1 min-w-0 bg-transparent text-zinc-100 text-base sm:text-sm px-1.5 py-1.5 sm:py-2 focus:outline-none"
                />

                <button
                  type="button"
                  onClick={() => {
                    setEmojiOpen(false);
                    setAttachOpen((v) => !v);
                  }}
                  className={`p-2 rounded-full transition-colors shrink-0 ${
                    attachOpen ? 'text-pink-300 bg-white/10' : 'text-zinc-400 hover:text-white'
                  }`}
                  aria-label={tr('Attachments', 'Lampiran')}
                >
                  <Paperclip className="w-5 h-5" />
                </button>

                {!inputText.trim() && (
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="p-2 text-zinc-400 hover:text-white rounded-full transition-colors shrink-0"
                    aria-label={tr('Camera', 'Kamera')}
                  >
                    <Camera className="w-5 h-5" />
                  </button>
                )}
              </div>

              <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept="image/*,video/*"
                onChange={handleMediaPicked}
              />
              <input
                type="file"
                ref={cameraInputRef}
                className="hidden"
                accept="image/*"
                capture="environment"
                onChange={handleMediaPicked}
              />
              <input
                type="file"
                ref={docInputRef}
                className="hidden"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                onChange={handleSendDocument}
              />

              {inputText.trim() ? (
                <button
                  type="submit"
                  disabled={sending}
                  className="p-3 text-[#09090b] rounded-full active:scale-95 transition-all flex-shrink-0 disabled:opacity-50"
                  style={{ background: 'var(--color-accent)' }}
                  aria-label={tr('Send message', 'Kirim pesan')}
                >
                  <Send className="w-5 h-5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsRecording(true)}
                  className="p-3 rounded-full hover:bg-white/[0.08] active:scale-95 transition-all flex-shrink-0"
                  style={{ color: 'var(--color-accent)' }}
                  aria-label={tr('Record voice message', 'Rekam pesan suara')}
                >
                  <Mic className="w-5 h-5" />
                </button>
              )}
            </form>
          )}
        </div>

        {/* Rich WhatsApp-style Action Modals (Location, Contact, Poll, Event, Save to Calendar, Call Room) */}
        <ChatActionModal
          key={actionModal ? `${actionModal.type}-${actionModal.messageId || 'new'}` : 'closed'}
          modal={actionModal}
          onClose={() => setActionModal(null)}
          onSendRich={handleSendRich}
          onSaveToCalendar={handleSaveToCalendar}
          sending={sending}
        />

        {/* WhatsApp-style Partner Contact Info & Shared Media Sheet */}
        <ChatPartnerProfileModal
          open={partnerProfileOpen}
          partnerId={parseInt(id, 10)}
          initialPartner={partnerInfo}
          currentUserId={currentUser?.id}
          onClose={() => setPartnerProfileOpen(false)}
          onStartCall={(callType) => handleStartCall(callType)}
          onOpenSearch={() => setSearchOpen(true)}
          onJumpToMessage={(msgId) => scrollToMessage(msgId)}
        />

        {/* Media Preview + Caption Modal */}
        {pendingMedia && (
          <div className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-md flex flex-col animate-fade-in">
            <div className="flex items-center justify-between px-4 py-3 pt-safe border-b border-white/10">
              <button
                type="button"
                onClick={closePendingMedia}
                className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white"
              >
                {t('common.cancel')}
              </button>
              <span className="text-xs font-semibold text-zinc-400">{tr('Preview', 'Pratinjau')}</span>
              <div className="w-14" />
            </div>

            <div className="flex-1 flex items-center justify-center p-4 overflow-hidden">
              {pendingMedia.isVideo ? (
                <video
                  src={pendingMedia.previewUrl}
                  controls
                  playsInline
                  className="max-w-full max-h-[70vh] rounded-2xl"
                />
              ) : (
                <img
                  src={pendingMedia.previewUrl}
                  alt="Preview"
                  className="max-w-full max-h-[70vh] object-contain rounded-2xl"
                />
              )}
            </div>

            <form
              onSubmit={handleConfirmSendMedia}
              className="p-4 pb-safe bg-[#131316] border-t border-white/10 flex items-center gap-2 max-w-2xl w-full mx-auto"
            >
              <input
                type="text"
                value={pendingMedia.caption}
                onChange={(e) => setPendingMedia((prev) => ({ ...prev, caption: e.target.value }))}
                placeholder={tr('Add a caption... (optional)', 'Tambahkan keterangan... (opsional)')}
                className="flex-1 bg-[#1c1c22] text-white text-base sm:text-sm border border-white/10 rounded-full px-4 py-2.5 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending}
                className="btn-primary px-5 py-2.5 rounded-full text-sm font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {sending ? tr('Sending...', 'Mengirim...') : t('story.send')}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
