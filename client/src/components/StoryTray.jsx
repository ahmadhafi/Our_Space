import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Image as ImageIcon, Type, Plus, X } from 'lucide-react';
import { apiGet } from '../hooks/useApi';
import { getMediaUrl } from '../utils/media';
import { useT } from '../i18n';
import useSWR from 'swr';

function StoryStatusRing({ stories = [], userId }) {
  const count = Math.max(1, stories.length);
  const size = 68;
  const strokeWidth = 2.6;
  const radius = (size - strokeWidth * 2) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * radius;
  const gradId = `story-grad-${userId}`;

  // Single story: continuous clean circle (Instagram style)
  if (count === 1) {
    const isSeen = Boolean(stories[0]?.viewed);
    return (
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="absolute inset-0 -rotate-90 pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="45%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#a855f7" />
          </linearGradient>
        </defs>
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke={isSeen ? 'rgba(255,255,255,0.18)' : `url(#${gradId})`}
          strokeWidth={isSeen ? 1.8 : strokeWidth}
          className="transition-all duration-300"
        />
      </svg>
    );
  }

  // Multiple stories: segmented ring (WhatsApp Status style)
  const gap = Math.min(6, circumference / (count * 3));
  const segLen = Math.max(4, (circumference - gap * count) / count);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="absolute inset-0 -rotate-90 pointer-events-none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="45%" stopColor="#f43f5e" />
          <stop offset="100%" stopColor="#a855f7" />
        </linearGradient>
      </defs>
      {stories.map((story, idx) => {
        const isSeen = Boolean(story.viewed);
        const offset = -(idx * (segLen + gap));
        return (
          <circle
            key={story.id || idx}
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke={isSeen ? 'rgba(255,255,255,0.18)' : `url(#${gradId})`}
            strokeWidth={isSeen ? 1.8 : strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${segLen} ${circumference - segLen}`}
            strokeDashoffset={offset}
            className="transition-all duration-300"
          />
        );
      })}
    </svg>
  );
}

export default function StoryTray({ onStoryClick, onCreateClick }) {
  const t = useT();
  const { data, error } = useSWR('/api/stories', apiGet, {
    revalidateOnFocus: true
  });
  const [showOptions, setShowOptions] = useState(false);
  const usersWithStories = data?.users || [];
  const loading = !data && !error;

  if (loading) return null;

  const handleSelectMode = (mode) => {
    setShowOptions(false);
    onCreateClick?.(mode);
  };

  return (
    <>
      <div className="flex gap-4 overflow-x-auto pb-4 pt-2 px-2 scrollbar-hide">
        {/* Create Story Button */}
        <div
          className="flex flex-col items-center gap-1 cursor-pointer flex-shrink-0 group"
          onClick={() => setShowOptions(true)}
        >
          <div
            className="w-[68px] h-[68px] rounded-full border-2 border-dashed flex items-center justify-center bg-[#18191f] relative transition-all group-active:scale-95 shadow-md"
            style={{ borderColor: 'var(--color-accent)' }}
          >
            <Camera className="w-6 h-6 text-zinc-300 group-hover:scale-110 transition-transform" />
            <div
              className="absolute bottom-0 right-0 w-5 h-5 text-black rounded-full flex items-center justify-center shadow-md border-2 border-[#09090B]"
              style={{ background: 'var(--color-accent)' }}
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
            </div>
          </div>
          <span className="text-xs text-zinc-300 font-medium mt-1 max-w-[68px] truncate text-center">
            {t('story.yourStory')}
          </span>
        </div>

        {/* Users with Active Stories (Unseen glowing ring -> turns off/grey once seen) */}
        {usersWithStories.map((storyUser) => {
          const stories = storyUser.stories || [];
          const allSeen = storyUser.all_viewed ?? (stories.length > 0 && stories.every((s) => s.viewed));
          return (
            <button
              key={storyUser.user_id}
              type="button"
              className="flex flex-col items-center gap-1 cursor-pointer flex-shrink-0 group focus:outline-none"
              onClick={() => onStoryClick(storyUser)}
            >
              <div className="relative w-[68px] h-[68px] flex items-center justify-center transition-transform group-active:scale-95">
                <StoryStatusRing stories={stories} userId={storyUser.user_id} />
                <div
                  className={`w-[58px] h-[58px] rounded-full border-2 border-[#09090B] overflow-hidden bg-[#1A1A1A] flex items-center justify-center transition-opacity ${
                    allSeen ? 'opacity-75' : 'opacity-100'
                  }`}
                >
                  {storyUser.avatar ? (
                    <img
                      src={getMediaUrl(storyUser.avatar)}
                      alt={storyUser.username}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xl font-bold text-white">
                      {storyUser.username.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
              </div>
              <span
                className={`text-xs font-medium mt-1 w-[68px] truncate text-center transition-colors ${
                  allSeen ? 'text-zinc-500' : 'text-white'
                }`}
              >
                {storyUser.display_name || storyUser.username}
              </span>
            </button>
          );
        })}
      </div>

      {/* Story Mode Selection Sheet (Portaled above nav) */}
      {showOptions && createPortal(
        <div
          className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-4 animate-fade-in"
          onClick={() => setShowOptions(false)}
        >
          <div
            className="w-full max-w-sm bg-[#131316] border border-white/10 rounded-3xl p-5 space-y-3 shadow-2xl text-white animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-1 border-b border-white/5">
              <h3 className="font-bold text-base">{t('story.newStory')}</h3>
              <button
                type="button"
                onClick={() => setShowOptions(false)}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => handleSelectMode('camera')}
                className="btn-primary w-full py-3.5 px-4 rounded-2xl font-bold text-sm flex items-center justify-between transition-colors shadow-md active:scale-98"
              >
                <div className="flex items-center gap-3">
                  <Camera className="w-5 h-5" />
                  <span>{t('story.openCamera')}</span>
                </div>
                <span className="text-xs bg-black/15 px-2 py-0.5 rounded-full font-medium">
                  {t('story.photoVideo')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectMode('gallery')}
                className="w-full py-3 px-4 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-medium text-sm flex items-center gap-3 transition-colors border border-white/5"
              >
                <ImageIcon className="w-5 h-5 text-zinc-300" />
                <span>{t('story.chooseLibrary')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectMode('text')}
                className="w-full py-3 px-4 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-medium text-sm flex items-center gap-3 transition-colors border border-white/5"
              >
                <Type className="w-5 h-5 text-zinc-300" />
                <span>{t('story.writeText')}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
