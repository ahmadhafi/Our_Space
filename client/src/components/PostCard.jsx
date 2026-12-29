import { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Heart,
  MessageCircle,
  Bookmark,
  MoreVertical,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Volume2
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { apiPost, apiPut, apiDelete } from '../hooks/useApi';
import { getMediaUrl } from '../utils/media';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';
import CommentSection from './CommentSection';

export default function PostCard({ post, onDelete, onUpdate, onBookmarkToggle }) {
  const { user } = useAuth();
  const { toast, confirm, openLightbox } = useUi();
  const { t, tr, locale } = useLanguage();

  const [liked, setLiked] = useState(Boolean(post.user_liked));
  const [likeCount, setLikeCount] = useState(Number(post.like_count) || 0);
  const [bookmarked, setBookmarked] = useState(Boolean(post.user_bookmarked));
  const [commentCount, setCommentCount] = useState(Number(post.comment_count) || 0);
  const [caption, setCaption] = useState(post.text || '');

  const [likeLoading, setLikeLoading] = useState(false);
  const [bookmarkLoading, setBookmarkLoading] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showComments, setShowComments] = useState(false);

  // Edit caption state
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(post.text || '');
  const [savingEdit, setSavingEdit] = useState(false);

  // Carousel & Double-tap heart animation state
  const [slideIdx, setSlideIdx] = useState(0);
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const touchStartX = useRef(null);
  const lastTapRef = useRef(0);

  const canManage = Boolean(user?.id === post.user_id || user?.is_admin);
  const mediaList = post.media || [];
  const imageItems = mediaList
    .filter((m) => m.media_type === 'image')
    .map((m) => ({ url: getMediaUrl(m.file_path), caption: caption || undefined }));

  const handleLike = async (forceLikeOnly = false) => {
    if (likeLoading) return;
    if (forceLikeOnly && liked) return;

    setLikeLoading(true);
    const prevLiked = liked;
    const prevCount = likeCount;
    const nextLiked = forceLikeOnly ? true : !prevLiked;

    setLiked(nextLiked);
    setLikeCount(nextLiked ? prevCount + 1 : Math.max(0, prevCount - 1));

    try {
      const data = await apiPost(`/api/posts/${post.id}/like`, {});
      setLiked(Boolean(data.liked));
      setLikeCount(Number(data.like_count) || 0);
    } catch {
      setLiked(prevLiked);
      setLikeCount(prevCount);
      toast.error(tr('Failed to update like', 'Gagal memperbarui suka'));
    } finally {
      setLikeLoading(false);
    }
  };

  const handleBookmark = async () => {
    if (bookmarkLoading) return;
    setBookmarkLoading(true);
    const prev = bookmarked;
    setBookmarked(!prev);

    try {
      const data = await apiPost(`/api/posts/${post.id}/bookmark`, {});
      const nextState = Boolean(data.bookmarked);
      setBookmarked(nextState);
      toast.success(nextState ? tr('Saved to Memories', 'Disimpan ke Kenangan') : tr('Removed from Saved Memories', 'Dihapus dari Kenangan Tersimpan'));
      if (onBookmarkToggle) onBookmarkToggle(post.id, nextState);
    } catch {
      setBookmarked(prev);
      toast.error(tr('Failed to update bookmark', 'Gagal memperbarui simpanan'));
    } finally {
      setBookmarkLoading(false);
    }
  };

  const handleSaveCaption = async () => {
    setSavingEdit(true);
    try {
      const data = await apiPut(`/api/posts/${post.id}`, { text: editDraft.trim() });
      const updatedText = data.post?.text ?? editDraft.trim();
      setCaption(updatedText);
      setIsEditing(false);
      toast.success(tr('Caption updated', 'Keterangan diperbarui'));
      if (onUpdate) onUpdate({ ...post, text: updatedText });
    } catch (err) {
      toast.error(err.message || tr('Failed to update caption', 'Gagal memperbarui keterangan'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    setShowMenu(false);
    const ok = await confirm({
      title: tr('Delete this post?', 'Hapus kiriman ini?'),
      message: tr('This memory and its comments will be permanently removed.', 'Kenangan ini beserta komentarnya akan dihapus permanen.'),
      confirmText: t('common.delete'),
      danger: true
    });
    if (!ok) return;

    try {
      await apiDelete(`/api/posts/${post.id}`);
      toast.success(tr('Post deleted', 'Kiriman dihapus'));
      if (onDelete) onDelete(post.id);
    } catch (err) {
      toast.error(err.message || tr('Failed to delete post', 'Gagal menghapus kiriman'));
    }
  };

  const handleMediaTap = (mediaItem) => {
    const now = Date.now();
    const isDoubleTap = now - lastTapRef.current < 280;
    lastTapRef.current = now;

    if (isDoubleTap) {
      setShowHeartBurst(true);
      setTimeout(() => setShowHeartBurst(false), 700);
      handleLike(true);
      return;
    }

    if (mediaItem.media_type === 'image') {
      // Wait briefly to see if user double-taps; otherwise open lightbox
      const tapTime = now;
      setTimeout(() => {
        if (lastTapRef.current === tapTime) {
          const imgIndex = imageItems.findIndex((img) => img.url === getMediaUrl(mediaItem.file_path));
          openLightbox(imageItems, imgIndex >= 0 ? imgIndex : 0);
        }
      }, 240);
    }
  };

  const stepSlide = (delta) => {
    if (mediaList.length <= 1) return;
    setSlideIdx((prev) => (prev + delta + mediaList.length) % mediaList.length);
  };

  const formatTime = (dateStr) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = (now - date) / 1000;

    if (diff < 60) return tr('just now', 'baru saja');
    if (diff < 3600) return tr(`${Math.floor(diff / 60)}m ago`, `${Math.floor(diff / 60)} mnt lalu`);
    if (diff < 86400) return tr(`${Math.floor(diff / 3600)}h ago`, `${Math.floor(diff / 3600)} jam lalu`);
    if (diff < 604800) return tr(`${Math.floor(diff / 86400)}d ago`, `${Math.floor(diff / 86400)} hr lalu`);
    return date.toLocaleDateString(locale, {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    });
  };

  const activeMedia = mediaList[slideIdx];

  return (
    <div className="app-card overflow-hidden animate-fade-in mb-5">
      {/* Header */}
      <div className="flex items-start gap-3 p-4 pb-2">
        <Link to={`/profile/${post.username}`} className="flex-shrink-0">
          {post.avatar ? (
            <img
              src={getMediaUrl(post.avatar)}
              alt=""
              className="w-10 h-10 rounded-full object-cover border border-white/10"
            />
          ) : (
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center text-black font-bold"
              style={{ background: 'var(--color-accent)' }}
            >
              {post.username?.charAt(0).toUpperCase()}
            </div>
          )}
        </Link>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <Link
              to={`/profile/${post.username}`}
              className="font-bold text-white text-sm hover:underline truncate"
            >
              {post.display_name || post.username}
            </Link>
            <span className="text-xs text-zinc-500 truncate">@{post.username}</span>
          </div>
          <span className="text-xs text-zinc-500">{formatTime(post.created_at)}</span>
        </div>

        {/* 3-Dot Menu (only shown for owner / admin) */}
        {canManage && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMenu((v) => !v)}
              className="p-2 rounded-full hover:bg-white/10 transition-colors text-zinc-400 hover:text-white"
              aria-label={tr('Post options', 'Opsi kiriman')}
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {showMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
                <div className="absolute right-0 mt-1 w-44 bg-[#1C1C22] rounded-2xl shadow-2xl z-50 overflow-hidden border border-white/10 animate-scale-in origin-top-right">
                  <button
                    type="button"
                    onClick={() => {
                      setEditDraft(caption);
                      setIsEditing(true);
                      setShowMenu(false);
                    }}
                    className="w-full text-left px-4 py-3 text-sm text-zinc-200 font-medium hover:bg-white/5 transition-colors flex items-center gap-2.5"
                  >
                    <Pencil className="w-4 h-4 text-zinc-400" />
                    {tr('Edit Caption', 'Ubah Keterangan')}
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="w-full text-left px-4 py-3 text-sm text-red-400 font-semibold hover:bg-white/5 transition-colors flex items-center gap-2.5 border-t border-white/5"
                  >
                    <Trash2 className="w-4 h-4" />
                    {tr('Delete Post', 'Hapus Kiriman')}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Text content / Inline Caption Editor */}
      {isEditing ? (
        <div className="px-4 pb-3 space-y-2">
          <textarea
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            rows={3}
            maxLength={2000}
            className="input-field w-full text-sm resize-none"
            placeholder={tr('Write a caption...', 'Tulis keterangan...')}
            autoFocus
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              disabled={savingEdit}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-300 flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={handleSaveCaption}
              disabled={savingEdit}
              className="btn-primary px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              {savingEdit ? t('common.saving') : t('common.save')}
            </button>
          </div>
        </div>
      ) : (
        caption && (
          <p className="text-[15px] leading-relaxed px-4 pb-3 text-zinc-100 whitespace-pre-wrap break-words">
            {caption}
          </p>
        )
      )}

      {/* Media Carousel */}
      {mediaList.length > 0 && activeMedia && (
        <div
          className="relative w-full bg-black/40 select-none overflow-hidden"
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null || mediaList.length <= 1) return;
            const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
            const diff = endX - touchStartX.current;
            touchStartX.current = null;
            if (Math.abs(diff) > 45) {
              stepSlide(diff < 0 ? 1 : -1);
            }
          }}
        >
          {activeMedia.media_type === 'image' && (
            <img
              src={getMediaUrl(activeMedia.file_path)}
              alt={activeMedia.original_name || 'Post photo'}
              className="w-full max-h-[520px] object-cover cursor-pointer transition-opacity hover:opacity-95"
              onClick={() => handleMediaTap(activeMedia)}
            />
          )}

          {activeMedia.media_type === 'video' && (
            <video
              src={getMediaUrl(activeMedia.file_path)}
              controls
              playsInline
              className="w-full max-h-[520px] object-contain bg-black"
            />
          )}

          {activeMedia.media_type === 'audio' && (
            <div className="flex items-center gap-3 p-4 bg-[#1C1C22] mx-4 my-3 rounded-2xl border border-white/5">
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 text-black"
                style={{ background: 'var(--color-accent)' }}
              >
                <Volume2 className="w-5 h-5" />
              </div>
              <audio src={getMediaUrl(activeMedia.file_path)} controls className="flex-1 h-10" />
            </div>
          )}

          {/* Double-tap heart burst animation */}
          {showHeartBurst && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <Heart className="w-20 h-20 text-rose-500 fill-rose-500 drop-shadow-[0_0_24px_rgba(244,63,94,0.8)] animate-ping" />
            </div>
          )}

          {/* Multi-media carousel controls */}
          {mediaList.length > 1 && (
            <>
              <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md text-[11px] font-bold text-white border border-white/10">
                {slideIdx + 1} / {mediaList.length}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  stepSlide(-1);
                }}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center border border-white/10 transition-colors"
                aria-label="Previous media"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  stepSlide(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center border border-white/10 transition-colors"
                aria-label="Next media"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-sm">
                {mediaList.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSlideIdx(idx);
                    }}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === slideIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/40'
                    }`}
                    aria-label={`Slide ${idx + 1}`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => handleLike(false)}
            className={`flex items-center gap-1.5 text-sm transition-all duration-200 ${
              liked ? 'text-rose-500 scale-105' : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Heart className={`w-5 h-5 ${liked ? 'fill-rose-500' : ''}`} />
            <span className="font-semibold tabular-nums">{likeCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowComments((v) => !v)}
            className={`flex items-center gap-1.5 text-sm transition-all duration-200 ${
              showComments ? 'text-white' : 'text-zinc-300 hover:text-white'
            }`}
          >
            <MessageCircle className={`w-5 h-5 ${showComments ? 'fill-white/15' : ''}`} />
            <span className="font-semibold tabular-nums">{commentCount}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleBookmark}
          disabled={bookmarkLoading}
          className={`p-1.5 rounded-full transition-all ${
            bookmarked
              ? 'text-amber-400 scale-105'
              : 'text-zinc-400 hover:text-white hover:bg-white/5'
          }`}
          title={bookmarked ? tr('Saved to Memories', 'Disimpan ke Kenangan') : tr('Save Memory', 'Simpan Kenangan')}
          aria-label={bookmarked ? tr('Remove from Saved Memories', 'Hapus dari Kenangan Tersimpan') : tr('Save Memory', 'Simpan Kenangan')}
        >
          <Bookmark className={`w-5 h-5 ${bookmarked ? 'fill-amber-400' : ''}`} />
        </button>
      </div>

      {/* Comments Container */}
      {showComments && (
        <div className="px-4 pb-4 animate-fade-in">
          <CommentSection
            postId={post.id}
            comments={[]}
            onCommentAdded={() => setCommentCount((c) => c + 1)}
            onCommentDeleted={() => setCommentCount((c) => Math.max(0, c - 1))}
          />
        </div>
      )}
    </div>
  );
}
