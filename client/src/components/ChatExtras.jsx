import { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import useSWR from 'swr';
import {
  Image as ImageIcon,
  Camera,
  MapPin,
  UserRound,
  FileText,
  BarChart2,
  CalendarPlus,
  Phone,
  Video,
  ExternalLink,
  Copy,
  Check,
  Plus,
  X,
  LocateFixed,
  CalendarDays,
  Trash2,
  Sparkles,
  Upload
} from 'lucide-react';
import { apiGet, apiPost, apiDelete } from '../hooks/useApi';
import { useLanguage } from '../i18n';
import { getMediaUrl } from '../utils/media';
import { buildWaUrl } from '../utils/whatsapp';

const QUICK_EMOJIS = [
  '🥰', '😘', '❤️', '🙏', '🥹', '🥲', '🫡', '😌',
  '😊', '😍', '😂', '🤣', '😭', '😅', '🤔', '🥺',
  '💕', '💖', '🫶', '✨', '🔥', '👍', '👏', '🤝',
  '🎉', '💍', '💐', '☕', '🍜', '🏠', '😴', '🤍'
];

export function ChatEmojiPicker({ open, onPick, onPickSticker, onClose }) {
  const { tr } = useLanguage();
  const [tab, setTab] = useState('emoji'); // 'emoji' | 'stickers'
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileRef = useRef(null);

  const { data: stickersData, mutate: mutateStickers } = useSWR(
    open && tab === 'stickers' ? '/api/chat/stickers' : null,
    apiGet
  );
  const stickers = stickersData?.stickers || [];

  if (!open) return null;

  const handleUploadSticker = async (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!file) return;
    setUploading(true);
    setUploadError('');
    try {
      const fd = new FormData();
      fd.append('sticker', file);
      fd.append('label', file.name.replace(/\.[^.]+$/, '').slice(0, 30));
      await apiPost('/api/chat/stickers', fd);
      await mutateStickers();
    } catch (err) {
      setUploadError(err.message || tr('Upload failed', 'Gagal mengunggah'));
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteSticker = async (e, stickerId) => {
    e.stopPropagation();
    try {
      await apiDelete(`/api/chat/stickers/${stickerId}`);
      await mutateStickers();
    } catch {
      // ignore
    }
  };

  return (
    <div className="px-3 py-2.5 bg-[#16161c] border-t border-white/10 animate-fade-in space-y-2">
      {/* Compact Emoji | Stickers Tabs */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 bg-white/[0.05] p-0.5 rounded-xl">
          <button
            type="button"
            onClick={() => setTab('emoji')}
            className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
              tab === 'emoji' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Emoji
          </button>
          <button
            type="button"
            onClick={() => setTab('stickers')}
            className={`px-3 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
              tab === 'stickers' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>{tr('Our Stickers', 'Stiker Kita')}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {tab === 'stickers' && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/webp,image/gif,image/jpeg"
                className="hidden"
                onChange={handleUploadSticker}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white disabled:opacity-50"
              >
                <Upload className="w-3 h-3" />
                <span>{uploading ? tr('Adding…', 'Mengunggah…') : tr('+ Sticker', '+ Stiker')}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] text-zinc-400 hover:text-white px-2 py-0.5"
          >
            OK
          </button>
        </div>
      </div>

      {tab === 'emoji' ? (
        <div className="grid grid-cols-8 gap-1">
          {QUICK_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => onPick(em)}
              className="h-9 rounded-xl hover:bg-white/10 active:scale-125 text-xl flex items-center justify-center transition-transform"
            >
              {em}
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-1.5">
          {uploadError && <p className="text-[11px] text-rose-400">{uploadError}</p>}
          {stickers.length === 0 ? (
            <div className="py-5 text-center space-y-2">
              <p className="text-xs text-zinc-400">
                {tr(
                  'Upload your favorite couple photos, memes, or GIFs as custom stickers!',
                  'Upload foto berdua, meme, atau GIF favorit jadi stiker khusus kalian!'
                )}
              </p>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="btn-secondary text-[11px] py-1.5 px-3"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tr('Add First Sticker', 'Tambah Stiker Pertama')}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-44 overflow-y-auto pr-1">
              {stickers.map((st) => (
                <div
                  key={st.id}
                  className="relative group aspect-square rounded-2xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.07] p-1.5 flex items-center justify-center cursor-pointer transition-all active:scale-95"
                  onClick={() => {
                    onPickSticker?.(st);
                    onClose?.();
                  }}
                >
                  <img
                    src={getMediaUrl(st.file_path)}
                    alt={st.label || 'Sticker'}
                    className="w-full h-full object-contain"
                    loading="lazy"
                  />
                  <button
                    type="button"
                    onClick={(e) => handleDeleteSticker(e, st.id)}
                    className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-zinc-900/90 border border-white/15 text-zinc-400 hover:text-rose-400 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    title={tr('Delete sticker', 'Hapus stiker')}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ChatAttachmentSheet({ open, onClose, onSelect }) {
  const { tr } = useLanguage();
  if (!open) return null;

  const items = [
    { id: 'gallery', label: tr('Gallery', 'Galeri'), Icon: ImageIcon, bg: 'bg-sky-500/20 text-sky-300 border-sky-400/25' },
    { id: 'camera', label: tr('Camera', 'Kamera'), Icon: Camera, bg: 'bg-pink-500/20 text-pink-300 border-pink-400/25' },
    { id: 'location', label: tr('Location', 'Lokasi'), Icon: MapPin, bg: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/25' },
    { id: 'contact', label: tr('Contact', 'Kontak'), Icon: UserRound, bg: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/25' },
    { id: 'document', label: tr('Document', 'Dokumen'), Icon: FileText, bg: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/25' },
    { id: 'poll', label: tr('Poll', 'Voting'), Icon: BarChart2, bg: 'bg-amber-500/20 text-amber-300 border-amber-400/25' },
    { id: 'event', label: tr('Event', 'Event'), Icon: CalendarPlus, bg: 'bg-rose-500/20 text-rose-300 border-rose-400/25' }
  ];

  return (
    <div className="px-4 py-3.5 bg-[#15151b] border-t border-white/10 animate-fade-in">
      <div className="grid grid-cols-4 gap-y-3 gap-x-2 max-w-md mx-auto">
        {items.map(({ id, label, Icon, bg }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              onClose?.();
              onSelect?.(id);
            }}
            className="flex flex-col items-center gap-1.5 group active:scale-95 transition-transform"
          >
            <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${bg} group-hover:brightness-110`}>
              <Icon className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-medium text-zinc-300">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function RichMessageBubble({ msg, isMe, currentUserId, onVote, onCallBack }) {
  const { tr } = useLanguage();
  const meta = msg.meta_json || {};
  const kind = msg.msg_kind || 'text';

  if (kind === 'sticker' && meta.file_path) {
    return (
      <div className="py-0.5">
        <img
          src={getMediaUrl(meta.file_path)}
          alt={meta.label || 'Sticker'}
          className="w-36 h-36 sm:w-40 sm:h-40 object-contain drop-shadow-lg select-none"
          loading="lazy"
        />
      </div>
    );
  }

  if (kind === 'location') {
    const mapsUrl = meta.mapsUrl || (meta.lat != null ? `https://www.google.com/maps?q=${meta.lat},${meta.lng}` : '#');
    return (
      <a
        href={mapsUrl}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => e.stopPropagation()}
        className={`flex items-center gap-2.5 p-2.5 rounded-xl mb-1 border transition-opacity hover:opacity-90 ${
          isMe ? 'bg-black/15 border-black/20 text-[#09090b]' : 'bg-white/5 border-white/10 text-zinc-100'
        }`}
      >
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isMe ? 'bg-black/15' : 'bg-emerald-500/20 text-emerald-300'}`}>
          <MapPin className="w-[18px] h-[18px]" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold truncate">{meta.label || tr('Shared Location', 'Lokasi Dibagikan')}</p>
          <p className="text-[10px] opacity-75 inline-flex items-center gap-1">
            {tr('Open in Google Maps', 'Buka di Google Maps')}
            <ExternalLink className="w-2.5 h-2.5" />
          </p>
        </div>
      </a>
    );
  }

  if (kind === 'contact') {
    const waUrl = buildWaUrl(meta.phone, `Halo ${meta.name || ''}`);
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`p-2.5 rounded-xl mb-1 border space-y-2 min-w-[200px] ${
          isMe ? 'bg-black/15 border-black/20 text-[#09090b]' : 'bg-white/5 border-white/10 text-zinc-100'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${isMe ? 'bg-black/15' : 'bg-cyan-500/20 text-cyan-300'}`}>
            <UserRound className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold truncate">{meta.name}</p>
            <p className="text-[11px] opacity-80 tabular-nums">{meta.phone}</p>
          </div>
        </div>
        <div className="flex gap-1.5 text-[10px] font-bold">
          <a
            href={`tel:${String(meta.phone || '').replace(/[^\d+]/g, '')}`}
            className={`flex-1 py-1.5 rounded-lg text-center ${isMe ? 'bg-black/15 hover:bg-black/25' : 'bg-white/10 hover:bg-white/20'}`}
          >
            {tr('Call', 'Telepon')}
          </a>
          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noreferrer"
              className={`flex-1 py-1.5 rounded-lg text-center ${isMe ? 'bg-black/15 hover:bg-black/25' : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'}`}
            >
              WhatsApp
            </a>
          )}
        </div>
      </div>
    );
  }

  if (kind === 'document' && msg.file_path) {
    const sizeKb = meta.size ? `${Math.max(1, Math.round(meta.size / 1024))} KB` : '';
    return (
      <a
        href={getMediaUrl(msg.file_path)}
        target="_blank"
        rel="noreferrer"
        download={meta.name || true}
        onClick={(e) => e.stopPropagation()}
        className={`flex items-center gap-2.5 p-2.5 rounded-xl mb-1 border min-w-[200px] ${
          isMe ? 'bg-black/15 border-black/20 text-[#09090b]' : 'bg-white/5 border-white/10 text-zinc-100'
        }`}
      >
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isMe ? 'bg-black/15' : 'bg-indigo-500/20 text-indigo-300'}`}>
          <FileText className="w-[18px] h-[18px]" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold truncate">{meta.name || msg.text}</p>
          <p className="text-[10px] opacity-75">{sizeKb ? `${sizeKb} · ` : ''}{tr('Tap to open', 'Ketuk untuk buka')}</p>
        </div>
      </a>
    );
  }

  if (kind === 'poll') {
    const options = Array.isArray(meta.options) ? meta.options : [];
    const votes = meta.votes || {};
    const totalVotes = Object.values(votes).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0);
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`p-2.5 rounded-xl mb-1 border space-y-2 min-w-[220px] ${
          isMe ? 'bg-black/10 border-black/15 text-[#09090b]' : 'bg-white/5 border-white/10 text-zinc-100'
        }`}
      >
        <div className="flex items-start gap-1.5">
          <BarChart2 className="w-4 h-4 shrink-0 mt-0.5 opacity-80" />
          <p className="text-xs font-bold leading-snug">{meta.question || msg.text}</p>
        </div>
        <div className="space-y-1.5">
          {options.map((opt, idx) => {
            const voters = Array.isArray(votes[String(idx)]) ? votes[String(idx)] : [];
            const votedMine = currentUserId ? voters.some((u) => Number(u) === Number(currentUserId)) : false;
            const pct = totalVotes > 0 ? Math.round((voters.length / totalVotes) * 100) : 0;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onVote?.(msg.id, idx)}
                className={`relative w-full text-left px-2.5 py-1.5 rounded-lg border overflow-hidden text-[11px] font-semibold transition-all ${
                  isMe
                    ? votedMine ? 'border-black/50 bg-black/20' : 'border-black/15 bg-black/5 hover:bg-black/10'
                    : votedMine ? 'border-pink-400/60 bg-pink-500/15' : 'border-white/10 bg-black/20 hover:bg-white/10'
                }`}
              >
                <div
                  className={`absolute inset-y-0 left-0 transition-all ${isMe ? 'bg-black/15' : 'bg-pink-500/20'}`}
                  style={{ width: `${pct}%` }}
                />
                <div className="relative flex items-center justify-between gap-2">
                  <span className="truncate">{votedMine ? '✓ ' : ''}{opt}</span>
                  <span className="tabular-nums opacity-75 shrink-0">{voters.length}</span>
                </div>
              </button>
            );
          })}
        </div>
        <p className="text-[10px] opacity-65 tabular-nums">
          {tr(`${totalVotes} vote(s)`, `${totalVotes} suara`)}
        </p>
      </div>
    );
  }

  if (kind === 'event') {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`p-2.5 rounded-xl mb-1 border space-y-1.5 min-w-[210px] ${
          isMe ? 'bg-black/15 border-black/20 text-[#09090b]' : 'bg-rose-500/10 border-rose-400/25 text-zinc-100'
        }`}
      >
        <div className="flex items-start gap-2">
          <CalendarDays className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold leading-snug">{meta.title || msg.text}</p>
            <p className="text-[10px] opacity-80 tabular-nums mt-0.5">{meta.event_date}</p>
          </div>
        </div>
        {meta.content && (
          <p className="text-[11px] opacity-85 whitespace-pre-line">{meta.content}</p>
        )}
        <div className="flex items-center justify-between pt-1 border-t border-current/10 text-[10px]">
          <span className="font-semibold opacity-80">✓ {tr('Saved to Calendar', 'Tercatat di Kalender')}</span>
          <Link to="/wedding" className="underline font-bold">
            {tr('Open', 'Lihat')}
          </Link>
        </div>
      </div>
    );
  }

  if (kind === 'call') {
    const isVideo = meta.call_type === 'video';
    const isInApp = Boolean(meta.in_app);
    const callStatus = meta.call_status || 'ended';
    const durationSec = Number(meta.duration_sec || 0);
    const formatCallDuration = (sec) => {
      if (!sec || sec <= 0) return '';
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
    };
    const isBadStatus = callStatus === 'missed' || callStatus === 'declined';
    const statusLabel = (() => {
      if (callStatus === 'ringing') return tr('Calling…', 'Memanggil…');
      if (callStatus === 'accepted') return tr('Connected', 'Terhubung');
      if (callStatus === 'missed') return tr('Missed call', 'Tak terjawab');
      if (callStatus === 'declined') return tr('Declined', 'Ditolak');
      const dur = formatCallDuration(durationSec);
      return dur ? `${tr('Ended', 'Selesai')} · ${dur}` : tr('Ended', 'Selesai');
    })();

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`p-2.5 rounded-xl mb-1 border space-y-2 min-w-[210px] ${
          isMe
            ? 'bg-black/15 border-black/20 text-[#09090b]'
            : isBadStatus
            ? 'bg-rose-500/10 border-rose-400/25 text-zinc-100'
            : 'bg-emerald-500/10 border-emerald-400/25 text-zinc-100'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
              isMe
                ? 'bg-black/15'
                : isBadStatus
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-emerald-500/20 text-emerald-300'
            }`}
          >
            {isVideo ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold">
              {isVideo ? tr('Video Call', 'Panggilan Video') : tr('Voice Call', 'Panggilan Suara')}
            </p>
            <p className="text-[10px] opacity-80 tabular-nums">
              {isInApp ? statusLabel : (meta.started_by || statusLabel)}
            </p>
          </div>
        </div>
        {isInApp && onCallBack ? (
          <button
            type="button"
            onClick={() => onCallBack(isVideo ? 'video' : 'audio')}
            className={`block w-full text-center py-1.5 rounded-lg text-[11px] font-bold transition-opacity hover:opacity-90 ${
              isMe ? 'bg-black/20 text-[#09090b]' : 'bg-emerald-500 text-zinc-950'
            }`}
          >
            {tr('Call Back', 'Telepon Balik')}
          </button>
        ) : meta.room_url ? (
          <a
            href={meta.room_url}
            target="_blank"
            rel="noreferrer"
            className={`block w-full text-center py-1.5 rounded-lg text-[11px] font-bold transition-opacity hover:opacity-90 ${
              isMe ? 'bg-black/20 text-[#09090b]' : 'bg-emerald-500 text-zinc-950'
            }`}
          >
            {tr('Join Call Room', 'Gabung Panggilan')}
          </a>
        ) : null}
      </div>
    );
  }

  return null;
}

export function ChatActionModal({
  modal,
  onClose,
  onSendRich,
  onSaveToCalendar,
  sending
}) {
  const { tr } = useLanguage();
  const todayIso = new Date().toISOString().slice(0, 10);

  const [locLabel, setLocLabel] = useState('');
  const [locUrl, setLocUrl] = useState('');
  const [locLoading, setLocLoading] = useState(false);

  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState(['', '']);

  const [evTitle, setEvTitle] = useState(modal?.presetTitle || '');
  const [evDate, setEvDate] = useState(modal?.presetDate || todayIso);
  const [evCat, setEvCat] = useState(modal?.presetCategory || 'reflection');
  const [evContent, setEvContent] = useState(modal?.presetContent || '');
  const [evPinned, setEvPinned] = useState(false);

  const [copiedCall, setCopiedCall] = useState(false);

  if (!modal) return null;

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setLocLabel(tr('GPS unavailable on this browser', 'GPS tidak tersedia'));
      return;
    }
    setLocLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setLocLoading(false);
        await onSendRich('location', {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: locLabel.trim() || tr('My Current Location', 'Lokasi Saya Saat Ini')
        });
        onClose();
      },
      () => {
        setLocLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return createPortal(
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="modal-card w-full max-w-md space-y-3.5 border border-white/10">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">
            {modal.type === 'location' && tr('Share Location', 'Kirim Lokasi')}
            {modal.type === 'contact' && tr('Share Contact', 'Kirim Kontak')}
            {modal.type === 'poll' && tr('Create Couple Poll', 'Buat Voting Berdua')}
            {modal.type === 'event' && tr('Create Event (Auto-sync Calendar)', 'Buat Event (Otomatis ke Kalender)')}
            {modal.type === 'save_calendar' && tr('Save Point to Calendar', 'Catat Poin ke Kalender')}
            {modal.type === 'call' && (modal.callType === 'video' ? tr('Video Call Ready', 'Siap Video Call') : tr('Voice Call Ready', 'Siap Telepon'))}
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* LOCATION */}
        {modal.type === 'location' && (
          <div className="space-y-3">
            <input
              type="text"
              value={locLabel}
              onChange={(e) => setLocLabel(e.target.value)}
              placeholder={tr('Place label (optional, e.g. Cafe / Home)', 'Nama tempat (opsional, cth. Kafe / Rumah)')}
              className="input-field w-full text-xs"
            />
            <button
              type="button"
              disabled={locLoading || sending}
              onClick={handleUseGps}
              className="btn-primary w-full text-xs py-2.5 inline-flex items-center justify-center gap-1.5"
            >
              <LocateFixed className="w-4 h-4" />
              {locLoading ? tr('Getting GPS…', 'Mengambil GPS…') : tr('Send Current GPS Location', 'Kirim Lokasi GPS Saat Ini')}
            </button>
            <div className="border-t border-white/10 pt-3 space-y-2">
              <p className="text-[11px] text-zinc-400">{tr('Or paste a Google Maps link:', 'Atau tempel tautan Google Maps:')}</p>
              <input
                type="url"
                value={locUrl}
                onChange={(e) => setLocUrl(e.target.value)}
                placeholder="https://maps.google.com/..."
                className="input-field w-full text-xs"
              />
              <button
                type="button"
                disabled={!locUrl.trim() || sending}
                onClick={async () => {
                  await onSendRich('location', { url: locUrl.trim(), label: locLabel.trim() || tr('Shared Map Link', 'Tautan Lokasi') });
                  onClose();
                }}
                className="btn-secondary w-full text-xs py-2"
              >
                {tr('Send Map Link', 'Kirim Tautan Peta')}
              </button>
            </div>
          </div>
        )}

        {/* CONTACT */}
        {modal.type === 'contact' && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!contactName.trim() || !contactPhone.trim()) return;
              await onSendRich('contact', { name: contactName.trim(), phone: contactPhone.trim() });
              onClose();
            }}
            className="space-y-2.5"
          >
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder={tr('Name (e.g. Catering Vendor)', 'Nama (cth. Vendor Katering)')}
              className="input-field w-full text-xs"
              required
            />
            <input
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder={tr('Phone / WhatsApp (e.g. 0812...)', 'Nomor HP / WA (cth. 0812...)')}
              className="input-field w-full text-xs"
              required
            />
            <button type="submit" disabled={sending} className="btn-primary w-full text-xs py-2.5">
              {tr('Send Contact Card', 'Kirim Kartu Kontak')}
            </button>
          </form>
        )}

        {/* POLL */}
        {modal.type === 'poll' && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const cleanOpts = pollOpts.map((o) => o.trim()).filter(Boolean);
              if (!pollQ.trim() || cleanOpts.length < 2) return;
              await onSendRich('poll', { question: pollQ.trim(), options: cleanOpts });
              onClose();
            }}
            className="space-y-2.5"
          >
            <input
              type="text"
              value={pollQ}
              onChange={(e) => setPollQ(e.target.value)}
              placeholder={tr('Question (e.g. Dinner tonight?)', 'Pertanyaan (cth. Makan malam di mana?)')}
              className="input-field w-full text-xs"
              required
            />
            <div className="space-y-1.5">
              {pollOpts.map((opt, idx) => (
                <div key={idx} className="flex gap-1.5">
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => setPollOpts((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                    placeholder={tr(`Option ${idx + 1}`, `Pilihan ${idx + 1}`)}
                    className="input-field flex-1 text-xs"
                    required={idx < 2}
                  />
                  {pollOpts.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setPollOpts((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-2 rounded-xl bg-white/5 text-zinc-400 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {pollOpts.length < 5 && (
                <button
                  type="button"
                  onClick={() => setPollOpts((prev) => [...prev, ''])}
                  className="text-[11px] text-pink-300 font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  {tr('Add option', 'Tambah pilihan')}
                </button>
              )}
            </div>
            <button type="submit" disabled={sending} className="btn-primary w-full text-xs py-2.5">
              {tr('Send Poll', 'Kirim Voting')}
            </button>
          </form>
        )}

        {/* EVENT / SAVE TO CALENDAR */}
        {(modal.type === 'event' || modal.type === 'save_calendar') && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!evTitle.trim()) return;
              const data = {
                title: evTitle.trim(),
                event_date: evDate,
                category: evCat,
                content: evContent.trim(),
                is_pinned: evPinned || evCat === 'reminder'
              };
              if (modal.type === 'save_calendar') {
                await onSaveToCalendar(modal.messageId, data);
              } else {
                await onSendRich('event', data);
              }
              onClose();
            }}
            className="space-y-2.5"
          >
            <input
              type="text"
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              placeholder={tr('Title / key point…', 'Judul / poin pembahasan penting…')}
              className="input-field w-full text-xs"
              required
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={evDate}
                onChange={(e) => setEvDate(e.target.value)}
                className="input-field w-full text-xs"
                required
              />
              <select
                value={evCat}
                onChange={(e) => setEvCat(e.target.value)}
                className="input-field w-full text-xs"
              >
                <option value="moment">{tr('Moment / Date', 'Momen / Event')}</option>
                <option value="reminder">{tr('Calm Reminder', 'Pengingat Berantem')}</option>
                <option value="reflection">{tr('Reflection / Point', 'Refleksi & Solusi')}</option>
                <option value="appreciation">{tr('Appreciation', 'Apresiasi / Manis')}</option>
                <option value="promise">{tr('Promise / Goal', 'Janji & Target')}</option>
              </select>
            </div>
            <textarea
              rows={3}
              value={evContent}
              onChange={(e) => setEvContent(e.target.value)}
              placeholder={tr('Summary / agreement / context…', 'Ringkasan pembahasan atau kesepakatan…')}
              className="input-field w-full text-xs resize-none"
            />
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={evPinned || evCat === 'reminder'}
                onChange={(e) => setEvPinned(e.target.checked)}
                className="accent-pink-500"
              />
              {tr('Pin to "When We Argue" calm card', 'Sematkan ke kartu "Saat Lagi Berantem"')}
            </label>
            <button type="submit" disabled={sending} className="btn-primary w-full text-xs py-2.5">
              {modal.type === 'save_calendar'
                ? tr('Save to Calendar', 'Simpan ke Kalender')
                : tr('Send & Save to Calendar', 'Kirim & Catat ke Kalender')}
            </button>
          </form>
        )}

        {/* CALL ROOM READY */}
        {modal.type === 'call' && modal.roomUrl && (
          <div className="space-y-3 text-center py-2">
            <div className="w-14 h-14 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center justify-center mx-auto">
              {modal.callType === 'video' ? <Video className="w-6 h-6" /> : <Phone className="w-6 h-6" />}
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              {tr(
                'Private encrypted room created and sent to your partner with a push notification.',
                'Ruang panggilan privat terenkripsi sudah dikirim ke pasangan beserta notifikasi.'
              )}
            </p>
            <div className="flex gap-2">
              <a
                href={modal.roomUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-primary flex-1 text-xs py-2.5 inline-flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {tr('Open Call Room', 'Buka Ruang Panggilan')}
              </a>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(modal.roomUrl);
                    setCopiedCall(true);
                    setTimeout(() => setCopiedCall(false), 1800);
                  } catch {
                    // ignore
                  }
                }}
                className="btn-secondary text-xs px-3"
                title={tr('Copy link', 'Salin tautan')}
              >
                {copiedCall ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[10px] text-zinc-500">
              {tr(
                'Powered by encrypted Jitsi Meet (reliable on cPanel hosting).',
                'Menggunakan ruang terenkripsi Jitsi Meet (stabil di hosting cPanel).'
              )}
            </p>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
