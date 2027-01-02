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
import { FeedPostSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { Button } from '../components/ui/Button';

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
        <div className="space-y-4">
          <FeedPostSkeleton />
          <FeedPostSkeleton />
        </div>
      ) : posts.length === 0 ? (
        <EmptyState
          icon="✨"
          title={t('feed.noPosts')}
          description={t('feed.shareFirst')}
        />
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
              <Button
                variant="secondary"
                size="lg"
                loading={loadingMore}
                onClick={handleLoadMore}
                className="rounded-full px-8"
              >
                {loadingMore ? t('common.loading') : t('common.loadMore')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
