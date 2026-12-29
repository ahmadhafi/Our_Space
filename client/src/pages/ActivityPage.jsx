import { useState, useEffect, useCallback } from 'react';
import { apiGet, apiDelete } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../i18n';
import { getMediaUrl } from '../utils/media';
import { useUi } from '../components/UiProvider';

export default function ActivityPage() {
  const { user } = useAuth();
  const { toast, confirm } = useUi();
  const { t, tr } = useLanguage();
  const [logs, setLogs] = useState([]);
  const [users, setUsers] = useState([]);
  const [actionTypes, setActionTypes] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, hasMore: false, total: 0 });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const actionLabels = {
    POST_CREATED: { emoji: '📝', label: tr('Post Created', 'Kiriman Dibuat') },
    POST_DELETED: { emoji: '🗑️', label: tr('Post Deleted', 'Kiriman Dihapus') },
    COMMENT_ADDED: { emoji: '💬', label: tr('Comment Added', 'Komentar Ditambahkan') },
    FINANCE_ENTRY_ADDED: { emoji: '💰', label: tr('Finance Entry Added', 'Catatan Keuangan Ditambah') },
    FINANCE_ENTRY_EDITED: { emoji: '✏️', label: tr('Finance Entry Edited', 'Catatan Keuangan Diubah') },
    FINANCE_ENTRY_DELETED: { emoji: '❌', label: tr('Finance Entry Deleted', 'Catatan Keuangan Dihapus') },
    FINANCE_SETTLED: { emoji: '🤝', label: tr('Couple Balance Settled', 'Saldo Bersama Dilunasi') },
    WEDDING_TASK_COMPLETED: { emoji: '💍', label: tr('Wedding Task Done', 'Tugas Pernikahan Selesai') },
    WEDDING_VENDOR_UPDATED: { emoji: '🏛️', label: tr('Wedding Vendor Updated', 'Vendor Pernikahan Diperbarui') },
    WEDDING_SETTINGS_UPDATED: { emoji: '📅', label: tr('Wedding Plan Updated', 'Rencana Pernikahan Diperbarui') },
    PROFILE_UPDATED: { emoji: '👤', label: tr('Profile Updated', 'Profil Diperbarui') },
    THEME_CHANGED: { emoji: '🎨', label: tr('Theme Changed', 'Tema Diubah') },
    STORY_CREATED: { emoji: '🌟', label: tr('Story Created', 'Cerita Dibuat') },
    USER_LOGIN: { emoji: '🔓', label: tr('Login', 'Masuk') },
    USER_LOGOUT: { emoji: '🔒', label: tr('Logout', 'Keluar') }
  };

  // Filters
  const [filterUser, setFilterUser] = useState('');
  const [filterAction, setFilterAction] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');

  const buildQuery = useCallback((page) => {
    const params = new URLSearchParams();
    params.set('page', page);
    if (filterUser) params.set('user_id', filterUser);
    if (filterAction) params.set('action_type', filterAction);
    if (filterStartDate) params.set('start_date', filterStartDate);
    if (filterEndDate) params.set('end_date', filterEndDate);
    return `/api/activity?${params.toString()}`;
  }, [filterUser, filterAction, filterStartDate, filterEndDate]);

  const fetchLogs = useCallback(async (page = 1, append = false) => {
    try {
      const data = await apiGet(buildQuery(page));
      if (append) {
        setLogs(prev => [...prev, ...data.logs]);
      } else {
        setLogs(data.logs);
      }
      setUsers(data.users);
      setActionTypes(data.action_types);
      setPagination(data.pagination);
    } catch (err) {
      console.error('Failed to fetch activity:', err);
    }
  }, [buildQuery]);

  useEffect(() => {
    setLoading(true);
    fetchLogs(1).finally(() => setLoading(false));
  }, [fetchLogs]);

  const handleLoadMore = async () => {
    setLoadingMore(true);
    await fetchLogs(pagination.page + 1, true);
    setLoadingMore(false);
  };

  const formatRelativeTime = (dateStr) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = (now - date) / 1000;

    if (diff < 60) return tr('now', 'baru saja');
    if (diff < 3600) return tr(`${Math.floor(diff / 60)}m`, `${Math.floor(diff / 60)} mnt`);
    if (diff < 86400) return tr(`${Math.floor(diff / 3600)}h`, `${Math.floor(diff / 3600)} jam`);
    if (diff < 604800) return tr(`${Math.floor(diff / 86400)}d`, `${Math.floor(diff / 86400)} hr`);
    return tr(`${Math.floor(diff / 604800)}w`, `${Math.floor(diff / 604800)} mgg`);
  };

  const handleDeleteLog = async (id) => {
    const ok = await confirm({
      title: tr('Delete activity log?', 'Hapus riwayat aktivitas?'),
      message: tr('This entry will be permanently removed from the timeline.', 'Catatan ini akan dihapus permanen dari linimasa.'),
      confirmText: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/activity/${id}`);
      setLogs(prev => prev.filter(l => l.id !== id));
      toast.success(tr('Activity log deleted', 'Riwayat aktivitas dihapus'));
    } catch (err) {
      toast.error(err.message || tr('Failed to delete log', 'Gagal menghapus riwayat'));
    }
  };

  return (
    <div className="animate-fade-in px-4">
      <h1 className="text-2xl font-bold mb-6 text-white tracking-tight">
        {t('activity.title')}
      </h1>

      {/* Filters */}
      <div className="bg-[#1A1A1A] rounded-[2rem] p-4 sm:p-5 mb-4 border border-white/5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">{t('activity.user')}</label>
            <select
              value={filterUser}
              onChange={(e) => setFilterUser(e.target.value)}
              className="input-field text-sm py-2"
            >
              <option value="">{t('common.all')}</option>
              {users.map(u => (
                <option key={u.id} value={u.id}>{u.display_name || u.username}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">{t('activity.action')}</label>
            <select
              value={filterAction}
              onChange={(e) => setFilterAction(e.target.value)}
              className="input-field text-sm py-2"
            >
              <option value="">{t('common.all')}</option>
              {actionTypes.map(type => (
                <option key={type} value={type}>
                  {actionLabels[type]?.emoji} {actionLabels[type]?.label || type}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">{t('activity.from')}</label>
            <input
              type="date"
              value={filterStartDate}
              onChange={(e) => setFilterStartDate(e.target.value)}
              className="input-field text-sm py-2"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">{t('activity.to')}</label>
            <input
              type="date"
              value={filterEndDate}
              onChange={(e) => setFilterEndDate(e.target.value)}
              className="input-field text-sm py-2"
            />
          </div>
        </div>

        {(filterUser || filterAction || filterStartDate || filterEndDate) && (
          <button
            onClick={() => {
              setFilterUser('');
              setFilterAction('');
              setFilterStartDate('');
              setFilterEndDate('');
            }}
            className="text-xs mt-2 hover:underline"
            style={{ color: 'var(--color-accent)' }}
          >
            {tr('Clear all filters', 'Hapus semua filter')}
          </button>
        )}
      </div>

      {/* Results count */}
      <p className="text-xs text-gray-400 mb-3">
        {tr(`${pagination.total} entries`, `${pagination.total} catatan`)}
      </p>

      {/* Timeline */}
      {loading ? (
        <div className="flex justify-center py-12">
          <div className="spinner !w-8 !h-8" />
        </div>
      ) : logs.length === 0 ? (
        <div className="bg-[#1A1A1A] rounded-[2rem] p-8 text-center border border-white/5">
          <div className="text-3xl mb-2">📋</div>
          <p className="text-sm text-gray-500">{tr('No activity found', 'Tidak ada aktivitas ditemukan')}</p>
        </div>
      ) : (
        <div className="flex flex-col">
          {logs.map((log, index) => {
            const action = actionLabels[log.action_type] || { emoji: '📌', label: log.action_type };
            return (
              <div key={log.id} className="flex items-center gap-4 py-3 px-2 hover:bg-white/5 transition-colors animate-fade-in border-b border-white/10 last:border-0" style={{ animationDelay: `${index * 0.02}s` }}>
                {/* Avatar with Emoji Badge */}
                <div className="w-10 h-10 rounded-full flex items-center justify-center text-sm flex-shrink-0 relative shadow-sm" style={{ background: 'var(--color-accent)', color: 'white' }}>
                  {log.avatar ? (
                    <img src={getMediaUrl(log.avatar)} alt="" className="w-10 h-10 rounded-full object-cover" />
                  ) : (
                    <span className="font-bold text-xs">{log.username?.charAt(0).toUpperCase()}</span>
                  )}
                  <div className="absolute -bottom-1 -right-1 bg-[#1A1A1A] rounded-full p-[2px] text-[10px] shadow-sm">
                    {action.emoji}
                  </div>
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0 flex flex-col justify-center">
                  <p className="text-sm text-gray-300 leading-snug">
                    <span className="font-bold text-white mr-1.5">{log.display_name || log.username}</span>
                    {log.description}
                  </p>
                </div>

                {/* Time */}
                <div className="flex-shrink-0 text-xs text-gray-500 font-medium">
                  {formatRelativeTime(log.created_at)}
                </div>

                {/* Delete action for admin */}
                {Boolean(user?.is_admin) && (
                  <button
                    onClick={() => handleDeleteLog(log.id)}
                    className="flex-shrink-0 p-2 text-gray-500 hover:text-red-500 rounded-full hover:bg-red-500/10 transition-colors ml-2"
                    title={tr('Delete Activity Log', 'Hapus Riwayat Aktivitas')}
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                    </svg>
                  </button>
                )}
              </div>
            );
          })}

          {pagination.hasMore && (
            <div className="text-center py-4 mb-4">
              <button
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="btn-secondary px-8 py-3 rounded-full font-bold bg-[#2A2A2A] text-white border-none disabled:opacity-50 hover:bg-[#3A3A3A]"
              >
                {loadingMore ? t('common.loading') : t('common.loadMore')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
