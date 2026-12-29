import { useState, useEffect } from 'react';
import { Trash2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { apiGet, apiPost, apiDelete } from '../hooks/useApi';
import { getMediaUrl } from '../utils/media';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';

export default function CommentSection({ postId, comments: initialComments, onCommentAdded, onCommentDeleted }) {
  const { user } = useAuth();
  const { toast, confirm } = useUi();
  const { t, tr, locale } = useLanguage();
  const [comments, setComments] = useState(initialComments || []);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState(false);

  const handleDeleteComment = async (commentId) => {
    const ok = await confirm({
      title: tr('Delete comment?', 'Hapus komentar?'),
      message: tr('This comment will be removed.', 'Komentar ini akan dihapus.'),
      confirmText: t('common.delete'),
      danger: true
    });
    if (!ok) return;

    try {
      await apiDelete(`/api/posts/${postId}/comments/${commentId}`);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      if (onCommentDeleted) onCommentDeleted();
      toast.success(tr('Comment deleted', 'Komentar dihapus'));
    } catch (err) {
      toast.error(err.message || tr('Failed to delete comment', 'Gagal menghapus komentar'));
    }
  };

  useEffect(() => {
    if (!initialComments || initialComments.length === 0) {
      setCommentsLoading(true);
      apiGet(`/api/posts/${postId}/comments`)
        .then((data) => {
          setComments(data.comments || []);
        })
        .catch((err) => console.error('Failed to fetch comments:', err))
        .finally(() => setCommentsLoading(false));
    }
  }, [postId, initialComments]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!text.trim() || loading) return;

    setLoading(true);
    try {
      const data = await apiPost(`/api/posts/${postId}/comments`, { text: text.trim() });
      setComments((prev) => [...prev, data.comment]);
      setText('');
      if (onCommentAdded) onCommentAdded();
    } catch (err) {
      toast.error(err.message || tr('Failed to add comment', 'Gagal menambahkan komentar'));
    } finally {
      setLoading(false);
    }
  };

  const formatTime = (dateStr) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = (now - date) / 1000;

    if (diff < 60) return tr('just now', 'baru saja');
    if (diff < 3600) return tr(`${Math.floor(diff / 60)}m ago`, `${Math.floor(diff / 60)} mnt lalu`);
    if (diff < 86400) return tr(`${Math.floor(diff / 3600)}h ago`, `${Math.floor(diff / 3600)} jam lalu`);
    if (diff < 604800) return tr(`${Math.floor(diff / 86400)}d ago`, `${Math.floor(diff / 86400)} hr lalu`);
    return date.toLocaleDateString(locale);
  };

  return (
    <div className="mt-2 pt-3 border-t border-white/10 animate-fade-in">
      {/* Comment list */}
      <div className="space-y-3 mb-3 max-h-64 overflow-y-auto custom-scroll pr-1 mt-1">
        {commentsLoading ? (
          <div className="flex justify-center py-4">
            <div className="spinner !w-5 !h-5" />
          </div>
        ) : comments.length === 0 ? (
          <p className="text-sm text-zinc-500 italic">{tr('No comments yet. Be the first!', 'Belum ada komentar. Jadilah yang pertama!')}</p>
        ) : (
          comments.map((comment) => {
            const canDelete = Boolean(user?.id === comment.user_id || user?.is_admin);
            return (
              <div key={comment.id} className="flex gap-2.5 group">
                {comment.avatar ? (
                  <img
                    src={getMediaUrl(comment.avatar)}
                    alt=""
                    className="w-8 h-8 rounded-full object-cover flex-shrink-0 border border-white/15"
                  />
                ) : (
                  <div
                    className="w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center text-black text-xs font-bold"
                    style={{ background: 'var(--color-accent)' }}
                  >
                    {comment.username?.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="flex-1 min-w-0 bg-[#1C1C22] px-3 py-2 rounded-2xl rounded-tl-none border border-white/5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span className="text-sm font-bold text-white truncate">
                        {comment.display_name || comment.username}
                      </span>
                      <span className="text-[11px] text-zinc-500 flex-shrink-0">
                        {formatTime(comment.created_at)}
                      </span>
                    </div>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteComment(comment.id)}
                        className="text-zinc-500 hover:text-red-400 transition-colors p-1 rounded-full hover:bg-white/5 flex-shrink-0"
                        title={tr('Delete comment', 'Hapus komentar')}
                        aria-label={tr('Delete comment', 'Hapus komentar')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-[14px] mt-0.5 break-words text-zinc-100">{comment.text}</p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add comment form */}
      <form onSubmit={handleSubmit} className="flex gap-2 mt-3">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={tr('Add a comment...', 'Tulis komentar...')}
          className="input-field text-sm py-2.5 flex-1"
          maxLength={1000}
        />
        <button
          type="submit"
          disabled={!text.trim() || loading}
          className="btn-primary text-sm px-5 py-2.5 disabled:opacity-50 flex-shrink-0"
        >
          {loading ? '...' : tr('Post', 'Kirim')}
        </button>
      </form>
    </div>
  );
}
