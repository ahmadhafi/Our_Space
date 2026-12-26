import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Eye, Pause, Play, Trash2, X } from 'lucide-react';
import { getMediaUrl } from '../utils/media';
import { useAuth } from '../hooks/useAuth';
import { apiPost, apiDelete } from '../hooks/useApi';
import { useLanguage } from '../i18n';
import { useUi } from './UiProvider';

export default function StoryViewer({ user, onClose, onStoryDeleted, onStoryViewed }) {
  const { user: currentUser } = useAuth();
  const { t, tr, locale } = useLanguage();
  const { toast, confirm } = useUi();
  const stories = user?.stories || [];

  // Start at the first unseen story (like Instagram / WhatsApp), or 0 if all seen
  const [currentIndex, setCurrentIndex] = useState(() => {
    const firstUnseen = stories.findIndex((s) => !s.viewed);
    return firstUnseen >= 0 ? firstUnseen : 0;
  });
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const videoRef = useRef(null);
  const viewedSetRef = useRef(new Set());

  const currentStory = stories[currentIndex];
  const isOwnStory = currentUser && user?.user_id === currentUser.id;

  // Mark story as viewed immediately when displayed
  useEffect(() => {
    if (!currentStory?.id) return;
    if (viewedSetRef.current.has(currentStory.id)) return;
    viewedSetRef.current.add(currentStory.id);

    apiPost(`/api/stories/${currentStory.id}/view`, {})
      .then(() => {
        onStoryViewed?.(currentStory.id, user.user_id);
      })
      .catch(() => {
        // Retry allowed next time if request failed
        viewedSetRef.current.delete(currentStory.id);
      });
  }, [currentStory?.id, user?.user_id, onStoryViewed]);

  useEffect(() => {
    if (!currentStory) return;

    let animationFrame;
    let lastTime = Date.now();
    let currentElapsed = (progress / 100) * 5000;
    const duration = 5000; // 5 seconds for images/text

    const updateProgress = () => {
      const now = Date.now();
      const delta = now - lastTime;
      lastTime = now;

      if (!paused) {
        currentElapsed += delta;
        const newProgress = (currentElapsed / duration) * 100;
        if (newProgress < 100) {
          setProgress(newProgress);
        } else {
          handleNext();
          return;
        }
      }
      animationFrame = requestAnimationFrame(updateProgress);
    };

    if (currentStory.media_type === 'video') {
      if (videoRef.current && !paused) {
        videoRef.current.play().catch((e) => console.error('Autoplay prevented', e));
      } else if (videoRef.current && paused) {
        videoRef.current.pause();
      }
    } else {
      animationFrame = requestAnimationFrame(updateProgress);
    }

    return () => {
      cancelAnimationFrame(animationFrame);
    };
  }, [currentIndex, currentStory, paused]);

  // Reset progress when index changes
  useEffect(() => {
    setProgress(0);
  }, [currentIndex]);

  const handleNext = () => {
    if (currentIndex < stories.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      onClose();
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  };

  const handleVideoProgress = () => {
    if (videoRef.current && videoRef.current.duration) {
      const p = (videoRef.current.currentTime / videoRef.current.duration) * 100;
      setProgress(p);
    }
  };

  const sendReply = async (textOverride = null) => {
    const textToSend = textOverride || replyText;
    if (!textToSend.trim() || sending) return;

    setSending(true);
    try {
      const payload = {
        text: textToSend,
        reply_to_story_url: currentStory.media_type !== 'text' ? currentStory.file_path : null,
        reply_to_story_type: currentStory.media_type
      };

      await apiPost(`/api/chat/${user.user_id}`, payload);
      if (!textOverride) setReplyText('');
      setPaused(false);
    } catch (err) {
      console.error('Failed to reply', err);
      toast.error(tr('Failed to send reply', 'Gagal mengirim balasan'));
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async () => {
    setPaused(true);
    const ok = await confirm({
      title: tr('Delete Story?', 'Hapus Cerita?'),
      message: t('story.deleteConfirm'),
      confirmText: tr('Delete', 'Hapus'),
      danger: true
    });
    if (!ok) {
      setPaused(false);
      return;
    }

    try {
      await apiDelete(`/api/stories/${currentStory.id}`);
      if (onStoryDeleted) {
        onStoryDeleted(currentStory.id);
      }
      toast.success(tr('Story deleted', 'Cerita dihapus'));
      handleNext();
    } catch (err) {
      console.error('Failed to delete story', err);
      toast.error(tr('Failed to delete story', 'Gagal menghapus cerita'));
      setPaused(false);
    }
  };

  const handlePointerDown = (e) => {
    if (e.target.closest('input') || e.target.closest('button')) return;
    setPaused(true);
  };

  const handlePointerUp = (e) => {
    if (e.target.closest('input') || e.target.closest('button')) return;
    if (document.activeElement?.tagName !== 'INPUT') {
      setPaused(false);
    }
  };

  if (!currentStory) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[95] bg-black flex flex-col animate-fade-in touch-none"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Progress Bars */}
      <div className="absolute top-0 left-0 right-0 z-20 flex gap-1 p-2 sm:p-4 pt-4 sm:pt-6 pointer-events-none">
        {stories.map((s, i) => (
          <div key={s.id} className="flex-1 h-1 bg-white/30 rounded-full overflow-hidden">
            <div
              className="h-full bg-white transition-all ease-linear"
              style={{
                width: i === currentIndex ? `${progress}%` : (i < currentIndex ? '100%' : '0%'),
                transitionDuration: paused ? '0ms' : '100ms'
              }}
            />
          </div>
        ))}
      </div>

      {/* Header */}
      <div className="absolute top-6 left-0 right-0 z-20 flex items-center justify-between p-4 pointer-events-none">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full overflow-hidden bg-gray-800">
            {user.avatar ? (
              <img src={getMediaUrl(user.avatar)} className="w-full h-full object-cover" alt="" />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-white text-xs font-bold">
                {user.username.charAt(0).toUpperCase()}
              </div>
            )}
          </div>
          <div className="flex flex-col drop-shadow-md">
            <span className="text-white font-semibold text-sm">{user.display_name || user.username}</span>
            <span className="text-white/80 text-xs">
              {new Date(currentStory.created_at).toLocaleString(locale, {
                month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
              })}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setPaused(!paused); }}
            className="text-white p-2 drop-shadow-md hover:text-gray-300 transition-colors"
            aria-label={paused ? tr('Play', 'Putar') : tr('Pause', 'Jeda')}
          >
            {paused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
          </button>
          {isOwnStory && (
            <button
              type="button"
              onClick={handleDelete}
              className="text-white p-2 drop-shadow-md hover:text-rose-400 transition-colors"
              aria-label={tr('Delete story', 'Hapus cerita')}
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-white p-2 drop-shadow-md hover:text-gray-300 transition-colors"
            aria-label={t('common.close')}
          >
            <X className="w-6 h-6" />
          </button>
        </div>
      </div>

      {/* Tap Zones for Navigation */}
      <div className="absolute inset-0 z-10 flex">
        <div
          className="w-1/3 h-full cursor-pointer"
          onClick={() => {
            if (!paused || document.activeElement?.tagName !== 'INPUT') {
              handlePrev();
            }
          }}
        />
        <div
          className="w-2/3 h-full cursor-pointer"
          onClick={() => {
            if (!paused || document.activeElement?.tagName !== 'INPUT') {
              handleNext();
            }
          }}
        />
      </div>

      {/* Content */}
      <div className="flex-1 w-full h-full bg-gray-900 relative rounded-none overflow-hidden flex items-center justify-center">
        {currentStory.media_type === 'image' && (
          <img
            src={getMediaUrl(currentStory.file_path)}
            className="w-full h-full object-contain pointer-events-none"
            alt="Story"
          />
        )}

        {currentStory.media_type === 'video' && (
          <video
            ref={videoRef}
            src={getMediaUrl(currentStory.file_path)}
            className="w-full h-full object-contain pointer-events-none"
            playsInline
            onTimeUpdate={handleVideoProgress}
            onEnded={handleNext}
          />
        )}

        {/* Caption overlay for photo/video stories */}
        {currentStory.text_content && currentStory.media_type !== 'text' && (
          <div className="absolute bottom-20 left-4 right-4 z-20 pointer-events-none text-center">
            <span className="inline-block bg-black/60 backdrop-blur-md text-white px-4 py-2 rounded-2xl text-sm font-medium max-w-[90%] break-words shadow-lg border border-white/10">
              {currentStory.text_content}
            </span>
          </div>
        )}

        {currentStory.media_type === 'text' && (
          <div
            className="w-full h-full flex items-center justify-center p-8 text-center pointer-events-none"
            style={{ backgroundColor: currentStory.bg_color || '#FF3366' }}
          >
            <p className="text-white text-3xl font-bold font-sans drop-shadow-md whitespace-pre-wrap">
              {currentStory.text_content}
            </p>
          </div>
        )}
      </div>

      {/* Bottom Area: Partner View Indicator (own story) or Reply Bar */}
      {isOwnStory ? (
        <div className="absolute bottom-0 left-0 right-0 z-30 p-4 pb-safe bg-gradient-to-t from-black/80 to-transparent flex justify-center pointer-events-none">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-xs text-white/90">
            <Eye className="w-3.5 h-3.5 text-pink-300" />
            <span>
              {currentStory.view_count > 0 ? t('story.seenByPartner') : t('story.notSeenYet')}
            </span>
          </div>
        </div>
      ) : (
        <div className="absolute bottom-0 left-0 right-0 z-30 p-4 pb-safe bg-gradient-to-t from-black/80 to-transparent">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendReply();
            }}
            className="flex items-center gap-3 max-w-lg mx-auto"
          >
            <input
              type="text"
              placeholder={t('story.replyPlaceholder', { name: user.display_name || user.username })}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              onFocus={() => setPaused(true)}
              onBlur={() => setPaused(false)}
              className="flex-1 bg-black/40 border border-white/30 text-white rounded-full px-4 py-3 placeholder-white/70 focus:outline-none focus:bg-black/60 focus:border-white transition-colors"
            />
            {replyText.trim() ? (
              <button
                type="submit"
                disabled={sending}
                className="text-white font-bold px-3 py-2 disabled:opacity-50"
              >
                {t('story.send')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => sendReply(tr('❤️ Reacted to your story', '❤️ Menyukai ceritamu'))}
                disabled={sending}
                className="text-2xl hover:scale-110 transition-transform disabled:opacity-50"
              >
                ❤️
              </button>
            )}
          </form>
        </div>
      )}
    </div>,
    document.body
  );
}
