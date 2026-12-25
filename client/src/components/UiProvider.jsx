import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Info,
  X,
  ChevronLeft,
  ChevronRight,
  Download
} from 'lucide-react';
import { useLanguage } from '../i18n';

const UiContext = createContext(null);

export function UiProvider({ children }) {
  const { t, tr } = useLanguage();
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const [lightbox, setLightbox] = useState(null); // { items: [{ url, caption? }], index: number }
  const confirmResolveRef = useRef(null);
  const touchStartXRef = useRef(null);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback((type, message, duration = 3200) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    if (duration > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, duration);
    }
    return id;
  }, []);

  // Build stable object for toast methods
  const toastApi = useRef(null);
  if (!toastApi.current) {
    toastApi.current = {
      success: (msg, duration) => pushToast('success', msg, duration),
      error: (msg, duration) => pushToast('error', msg, duration ?? 4200),
      info: (msg, duration) => pushToast('info', msg, duration)
    };
  } else {
    toastApi.current.success = (msg, duration) => pushToast('success', msg, duration);
    toastApi.current.error = (msg, duration) => pushToast('error', msg, duration ?? 4200);
    toastApi.current.info = (msg, duration) => pushToast('info', msg, duration);
  }

  const confirm = useCallback(
    ({
      title,
      message = '',
      confirmText,
      cancelText,
      danger = false
    } = {}) => {
      return new Promise((resolve) => {
        confirmResolveRef.current = resolve;
        setConfirmState({
          title: title ?? tr('Are you sure?', 'Apakah kamu yakin?'),
          message,
          confirmText: confirmText ?? tr('Confirm', 'Konfirmasi'),
          cancelText: cancelText ?? t('common.cancel'),
          danger
        });
      });
    },
    [t, tr]
  );

  const handleConfirmClose = useCallback((result) => {
    const resolver = confirmResolveRef.current;
    confirmResolveRef.current = null;
    setConfirmState(null);
    if (resolver) resolver(result);
  }, []);

  const openLightbox = useCallback((images, startIndex = 0) => {
    const rawList = Array.isArray(images) ? images : [images];
    const items = rawList
      .filter(Boolean)
      .map((item) => (typeof item === 'string' ? { url: item } : item));
    if (items.length === 0) return;
    setLightbox({
      items,
      index: Math.max(0, Math.min(startIndex, items.length - 1))
    });
  }, []);

  const closeLightbox = useCallback(() => {
    setLightbox(null);
  }, []);

  const stepLightbox = useCallback((delta) => {
    setLightbox((prev) => {
      if (!prev || prev.items.length <= 1) return prev;
      const nextIndex = (prev.index + delta + prev.items.length) % prev.items.length;
      return { ...prev, index: nextIndex };
    });
  }, []);

  // Keyboard shortcuts for Lightbox & Confirm modal
  useEffect(() => {
    const onKeyDown = (e) => {
      if (lightbox) {
        if (e.key === 'Escape') closeLightbox();
        else if (e.key === 'ArrowRight') stepLightbox(1);
        else if (e.key === 'ArrowLeft') stepLightbox(-1);
      } else if (confirmState) {
        if (e.key === 'Escape') handleConfirmClose(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox, confirmState, closeLightbox, stepLightbox, handleConfirmClose]);

  return (
    <UiContext.Provider
      value={{
        toast: toastApi.current,
        confirm,
        openLightbox,
        closeLightbox
      }}
    >
      {children}

      {/* Floating Toasts */}
      <div
        className="fixed top-4 left-1/2 -translate-x-1/2 z-[120] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm pointer-events-none pt-safe"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const isSuccess = t.type === 'success';
          const isError = t.type === 'error';
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-2xl border backdrop-blur-xl shadow-2xl animate-fade-in text-sm font-medium ${
                isSuccess
                  ? 'bg-[#131316]/95 border-emerald-500/35 text-emerald-100'
                  : isError
                  ? 'bg-[#131316]/95 border-red-500/40 text-red-100'
                  : 'bg-[#131316]/95 border-white/15 text-zinc-100'
              }`}
            >
              {isSuccess ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              ) : isError ? (
                <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
              ) : (
                <Info className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--color-accent)' }} />
              )}
              <span className="flex-1 leading-snug">{t.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-zinc-500 hover:text-white p-0.5 rounded-full transition-colors"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Global Confirm Modal */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => handleConfirmClose(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#131316] border border-white/10 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-white">{confirmState.title}</h3>
              {confirmState.message && (
                <p className="text-sm text-zinc-400 leading-relaxed">{confirmState.message}</p>
              )}
            </div>
            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => handleConfirmClose(false)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 text-sm font-semibold transition-colors"
              >
                {confirmState.cancelText}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmClose(true)}
                className={`flex-1 py-2.5 px-4 rounded-xl text-sm font-bold transition-colors ${
                  confirmState.danger
                    ? 'bg-red-500 hover:bg-red-600 text-white'
                    : 'btn-primary'
                }`}
              >
                {confirmState.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Image Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[115] bg-black/95 backdrop-blur-md flex flex-col animate-fade-in select-none"
          onClick={closeLightbox}
          onTouchStart={(e) => {
            touchStartXRef.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartXRef.current === null) return;
            const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
            const diff = endX - touchStartXRef.current;
            touchStartXRef.current = null;
            if (Math.abs(diff) > 50) {
              stepLightbox(diff < 0 ? 1 : -1);
            }
          }}
        >
          {/* Top Bar */}
          <div
            className="flex items-center justify-between px-4 py-3 pt-safe z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-xs font-semibold text-zinc-400">
              {lightbox.items.length > 1
                ? `${lightbox.index + 1} / ${lightbox.items.length}`
                : tr('Photo', 'Foto')}
            </span>
            <div className="flex items-center gap-2">
              <a
                href={lightbox.items[lightbox.index]?.url}
                download
                target="_blank"
                rel="noopener noreferrer"
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
                title={tr('Download image', 'Unduh gambar')}
              >
                <Download className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={closeLightbox}
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
                aria-label={tr('Close lightbox', 'Tutup pratinjau')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Image Stage */}
          <div className="flex-1 relative flex items-center justify-center px-4 pb-6 overflow-hidden">
            {lightbox.items.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  stepLightbox(-1);
                }}
                className="absolute left-3 sm:left-6 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 flex items-center justify-center text-white transition-colors"
                aria-label="Previous image"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <img
              src={lightbox.items[lightbox.index]?.url}
              alt={lightbox.items[lightbox.index]?.caption || 'Fullscreen preview'}
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[82vh] object-contain rounded-xl shadow-2xl"
            />

            {lightbox.items.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  stepLightbox(1);
                }}
                className="absolute right-3 sm:right-6 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 flex items-center justify-center text-white transition-colors"
                aria-label="Next image"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Caption + Dots */}
          <div
            className="px-4 pb-6 pb-safe text-center space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            {lightbox.items[lightbox.index]?.caption && (
              <p className="text-sm text-zinc-200 max-w-xl mx-auto">
                {lightbox.items[lightbox.index].caption}
              </p>
            )}
            {lightbox.items.length > 1 && (
              <div className="flex items-center justify-center gap-1.5">
                {lightbox.items.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setLightbox((prev) => ({ ...prev, index: idx }))}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === lightbox.index ? 'w-5 bg-white' : 'w-1.5 bg-white/30'
                    }`}
                    aria-label={`View image ${idx + 1}`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </UiContext.Provider>
  );
}

export function useUi() {
  const ctx = useContext(UiContext);
  if (!ctx) {
    throw new Error('useUi must be used inside UiProvider');
  }
  return ctx;
}
