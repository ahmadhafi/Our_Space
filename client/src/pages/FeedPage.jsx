import { useState, useEffect, useCallback } from 'react';
import { useSWRConfig } from 'swr';
import { apiGet } from '../hooks/useApi';
import { useT } from '../i18n';
import CreatePost from '../components/CreatePost';
import PostCard from '../components/PostCard';
import StoryTray from '../components/StoryTray';
import StoryViewer from '../components/StoryViewer';
import CreateStory from '../components/CreateStory';
import WeddingBanner from '../components/WeddingBanner';
import CoupleMoodBar from '../components/CoupleMoodBar';

export default function FeedPage() {
  const { mutate } = useSWRConfig();
  const t = useT();
  const [posts, setPosts] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [viewingStoryUser, setViewingStoryUser] = useState(null);
  const [storyCreationMode, setStoryCreationMode] = useState(null);

  const fetchPosts = useCallback(async (pageNum, append = false) => {
    try {
      const data = await apiGet(`/api/posts?page=${pageNum}`);
      if (append) {
        setPosts(prev => [...prev, ...data.posts]);
      } else {
        setPosts(data.posts);
      }
      setHasMore(data.pagination.hasMore);
    } catch (err) {
      console.error('Failed to fetch posts:', err);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    fetchPosts(1).finally(() => setLoading(false));
  }, [fetchPosts]);

  const handleLoadMore = async () => {
    const nextPage = page + 1;
    setLoadingMore(true);
    await fetchPosts(nextPage, true);
    setPage(nextPage);
    setLoadingMore(false);
  };

  const handlePostCreated = (newPost) => {
    setPosts(prev => [newPost, ...prev]);
  };

  const handlePostDeleted = (postId) => {
    setPosts(prev => prev.filter(p => p.id !== postId));
  };

  const handleStoryViewed = useCallback((storyId, storyOwnerId) => {
    mutate(
      '/api/stories',
      (current) => {
        if (!current?.users) return current;
        const nextUsers = current.users.map((u) => {
          if (u.user_id !== storyOwnerId) return u;
          const nextStories = (u.stories || []).map((s) =>
            s.id === storyId ? { ...s, viewed: true } : s
          );
          const unseenCount = nextStories.filter((s) => !s.viewed).length;
          return {
            ...u,
            stories: nextStories,
            unseen_count: unseenCount,
            all_viewed: nextStories.length > 0 && unseenCount === 0
          };
        });
        return { ...current, users: nextUsers };
      },
      { revalidate: false }
    );
  }, [mutate]);

  return (
    <div className="animate-fade-in px-4 relative">
      {/* Story UI */}
      <StoryTray
        onStoryClick={(user) => setViewingStoryUser(user)}
        onCreateClick={(mode = 'camera') => setStoryCreationMode(mode)}
      />

      {/* Compact Daily Couple Mood Bar */}
      <CoupleMoodBar />

      {viewingStoryUser && (
        <StoryViewer
          user={viewingStoryUser}
          onStoryViewed={handleStoryViewed}
          onClose={() => {
            setViewingStoryUser(null);
            mutate('/api/stories');
          }}
          onStoryDeleted={() => {
            setViewingStoryUser(null);
            mutate('/api/stories');
          }}
        />
      )}

      {storyCreationMode && (
        <CreateStory
          initialMode={storyCreationMode}
          onClose={() => setStoryCreationMode(null)}
          onCreated={() => {
            setStoryCreationMode(null);
            mutate('/api/stories');
          }}
        />
      )}

      <WeddingBanner />

      <div className="mb-6 mt-2">
        <CreatePost onPostCreated={handlePostCreated} />
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="spinner !w-8 !h-8" />
        </div>
      ) : posts.length === 0 ? (
        <div className="app-card p-12 text-center">
          <div className="text-4xl mb-3">✨</div>
          <h3 className="font-semibold text-lg mb-1 text-zinc-100">{t('feed.noPosts')}</h3>
          <p className="text-zinc-500 text-sm">{t('feed.shareFirst')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map(post => (
            <PostCard
              key={post.id}
              post={post}
              onDelete={handlePostDeleted}
              onUpdate={(updated) => setPosts(prev => prev.map(p => p.id === updated.id ? { ...p, ...updated } : p))}
            />
          ))}

          {hasMore && (
            <div className="text-center py-4 mb-4">
              <button
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="btn-secondary px-8 py-3 rounded-full font-bold bg-[#2A2A2A] text-white disabled:opacity-50 hover:bg-[#3A3A3A] transition-colors border-none"
              >
                {loadingMore ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="spinner !w-4 !h-4" />
                    {t('common.loading')}
                  </span>
                ) : t('common.loadMore')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
