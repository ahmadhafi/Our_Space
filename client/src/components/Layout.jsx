import { useEffect, useState } from 'react';
import { Outlet, NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import useSWR from 'swr';
import { Bell, Search } from 'lucide-react';
import { apiGet } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { usePageVisible } from '../hooks/usePageVisible';
import { useLanguage } from '../i18n';
import { updateAppBadge } from '../utils/badging';
import { getMediaUrl } from '../utils/media';
import IosInstallPrompt from './IosInstallPrompt';
import NotificationCenterModal from './NotificationCenterModal';
import GlobalSearchModal from './GlobalSearchModal';
import AppLockGate from './AppLockGate';

export default function Layout() {
  const { user, logout } = useAuth();
  const { initTheme } = useTheme();
  const { t, tr } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const isVisible = usePageVisible();
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (user) {
      initTheme(user);
    }
  }, [user?.id, user?.theme_preset, user?.accent_color, user?.bg_color, initTheme]);

  const { data: chatData } = useSWR(user ? '/api/chat' : null, apiGet, {
    refreshInterval: isVisible ? 4000 : 0,
    revalidateOnFocus: true
  });

  const { data: notifData, mutate: mutateNotifs } = useSWR(
    user ? '/api/push/notifications?limit=5' : null,
    apiGet,
    {
      refreshInterval: isVisible ? 15000 : 0,
      revalidateOnFocus: true
    }
  );
  const unreadNotifCount = notifData?.unreadCount || 0;

  // Native Ours Android APK notification bridge: fire OS notification for newly arriving unread items
  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    const bridge = window.OursAndroid;
    if (!bridge || typeof bridge.showNotification !== 'function') return;
    if (localStorage.getItem('ours_android_notif_disabled') === '1') return;

    const list = notifData?.notifications;
    if (!Array.isArray(list) || list.length === 0) return;

    const storageKey = `ours_android_last_notif_id_${user.id}`;
    const storedRaw = localStorage.getItem(storageKey);
    const maxId = Math.max(...list.map((n) => Number(n.id) || 0));

    // Seed baseline on first run so historical notifications don't flood on login
    if (storedRaw === null) {
      localStorage.setItem(storageKey, String(maxId));
      return;
    }

    const lastSeenId = parseInt(storedRaw, 10) || 0;
    const freshUnread = list
      .filter((n) => !n.is_read && (Number(n.id) || 0) > lastSeenId)
      .sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));

    if (freshUnread.length > 0) {
      freshUnread.slice(-3).forEach((n) => {
        try {
          bridge.showNotification(
            String(n.title || 'Ours ✨'),
            String(n.body || ''),
            String(n.url || '/')
          );
        } catch {
          // ignore bridge error
        }
      });
      localStorage.setItem(storageKey, String(maxId));
    }
  }, [user?.id, notifData?.notifications]);

  const totalUnread = (chatData?.chats || []).reduce(
    (sum, c) => sum + (parseInt(c.unread_count, 10) || 0),
    0
  );

  useEffect(() => {
    updateAppBadge(totalUnread);
  }, [totalUnread]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        updateAppBadge(totalUnread);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
    };
  }, [totalUnread]);

  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    if (window.OursAndroid) return;
    if (!('serviceWorker' in navigator) || !('Notification' in window) || !('PushManager' in window)) return;
    if (Notification.permission !== 'granted') return;

    const timer = setTimeout(async () => {
      try {
        const { syncExistingPushSubscription } = await import('../hooks/usePushNotifications');
        await syncExistingPushSubscription();
      } catch (e) {
        console.warn('Push sync note:', e?.message || e);
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [user?.id]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  // All 6 items shown in tablet/desktop sidebar
  const sidebarNavItems = [
    { path: '/', label: t('nav.feed'), icon: HomeIcon },
    { path: '/wedding', label: t('nav.wedding'), icon: RingIcon },
    { path: '/chat', label: t('nav.chat'), icon: ChatIcon },
    { path: '/finance', label: t('nav.finance'), icon: ChartIcon },
    { path: '/activity', label: t('nav.activity'), icon: ClockIcon },
    { path: '/profile', label: t('nav.profile'), icon: UserIcon }
  ];

  // Clean 5-item thumb-friendly bottom tab bar for mobile (Activity is in top bar)
  const mobileNavItems = [
    { path: '/', label: t('nav.feed'), icon: HomeIcon },
    { path: '/wedding', label: t('nav.wedding'), icon: RingIcon },
    { path: '/chat', label: t('nav.chat'), icon: ChatIcon },
    { path: '/finance', label: t('nav.finance'), icon: ChartIcon },
    { path: '/profile', label: t('nav.profile'), icon: UserIcon }
  ];

  return (
    <div className="min-h-screen flex justify-center w-full" style={{ backgroundColor: 'var(--color-bg)' }}>
      <div className="w-full max-w-7xl min-h-screen relative flex flex-col md:flex-row">
        
        {/* Mobile Top App Bar (solid opaque background prevents iOS 26/27 PWA top-edge blur & tap blocking) */}
        {!location.pathname.startsWith('/chat/') && (
        <header
          className="md:hidden fixed top-0 left-0 right-0 z-50 px-4 pb-3 flex items-center justify-between bg-[#0b0a0e] border-b border-white/[0.08]"
          style={{
            paddingTop: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)',
            transform: 'translate3d(0, 0, 0)'
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/profile" className="flex items-center gap-2.5 active:scale-95 transition-transform min-h-[40px] cursor-pointer">
              {user?.avatar ? (
                <img src={getMediaUrl(user.avatar)} alt="" className="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0" />
              ) : (
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm text-[#09090b] shrink-0"
                  style={{ background: 'var(--color-accent)' }}
                >
                  {user?.username?.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-zinc-100 font-bold text-[15px] leading-tight tracking-tight truncate">Ours</h1>
                <p className="text-zinc-500 text-[10px] truncate">{t('layout.taglineMobile')}</p>
              </div>
            </Link>
          </div>
          
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-zinc-200 border border-white/[0.1] active:scale-95 transition-all cursor-pointer"
              title={tr('Search (Ctrl+K)', 'Cari (Ctrl+K)')}
              aria-label={tr('Search', 'Cari')}
            >
              <Search className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="relative min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-zinc-200 border border-white/[0.1] active:scale-95 transition-all cursor-pointer"
              title={tr('Notifications', 'Notifikasi')}
              aria-label={tr('Notifications', 'Notifikasi')}
            >
              <Bell className="w-[18px] h-[18px]" />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-pink-500 text-zinc-950 text-[9px] font-bold flex items-center justify-center">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>
            <Link
              to="/activity"
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-zinc-200 border border-white/[0.1] active:scale-95 transition-all cursor-pointer"
              title={t('layout.activityLog')}
              aria-label={t('layout.activityLog')}
            >
              <ClockIcon className="w-[18px] h-[18px]" />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full bg-white/[0.07] hover:bg-rose-500/15 text-zinc-300 hover:text-rose-400 border border-white/[0.1] active:scale-95 transition-all cursor-pointer"
              title={t('common.logout')}
              aria-label={t('common.logout')}
            >
              <LogoutIcon className="w-[18px] h-[18px]" />
            </button>
          </div>
        </header>
        )}

        {/* Tablet (Icon Rail) & Desktop (Full) Sidebar Navigation */}
        <aside className="hidden md:flex flex-col md:w-20 lg:w-64 md:px-3 lg:px-5 py-6 border-r border-white/[0.07] bg-[#0e0e11]/90 backdrop-blur-xl h-screen sticky top-0 shrink-0">
          <div className="flex items-center md:justify-center lg:justify-start gap-2 mb-6 px-1">
            <img src="/icon-192.png" alt="Ours" className="w-9 h-9 rounded-xl border border-white/10 shadow-md shrink-0" />
            <div className="hidden lg:block flex-1 min-w-0">
              <h1 className="text-zinc-100 font-bold text-base leading-tight tracking-tight">Ours</h1>
              <p className="text-zinc-500 text-[11px]">{t('layout.taglineDesktop')}</p>
            </div>
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="hidden lg:flex relative p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 transition-colors shrink-0"
              title={tr('Notifications', 'Notifikasi')}
              aria-label={tr('Notifications', 'Notifikasi')}
            >
              <Bell className="w-4 h-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-pink-500 text-zinc-950 text-[9px] font-bold flex items-center justify-center">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="mb-4 flex items-center md:justify-center lg:justify-between gap-2 md:px-0 lg:px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-400 hover:text-zinc-200 transition-colors"
            title={tr('Search everything (Ctrl+K)', 'Cari semua (Ctrl+K)')}
          >
            <span className="flex items-center gap-2">
              <Search className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline text-xs">{tr('Search…', 'Cari…')}</span>
            </span>
            <kbd className="hidden lg:inline-block text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-500 font-mono">
              ⌘K
            </kbd>
          </button>

          <nav className="space-y-1.5 flex-1">
            {sidebarNavItems.map(({ path, label, icon: Icon }) => (
              <NavLink
                key={path}
                to={path}
                end={path === '/'}
                title={label}
                className={({ isActive }) =>
                  `relative flex items-center md:justify-center lg:justify-between md:px-0 lg:px-3.5 py-2.5 rounded-xl font-medium transition-all duration-200 ${
                    isActive
                      ? 'text-[#09090b] font-semibold shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                  }`
                }
                style={({ isActive }) => isActive ? { background: 'var(--color-accent)' } : undefined}
              >
                <div className="flex items-center gap-3.5">
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="hidden lg:inline text-sm">{label}</span>
                </div>
                {path === '/chat' && totalUnread > 0 && (
                  <span className="md:absolute md:top-1 md:right-2 lg:static px-1.5 lg:px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                    {totalUnread > 99 ? '99+' : totalUnread}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="mt-auto pt-4 border-t border-white/[0.08] flex md:flex-col lg:flex-row items-center justify-between gap-3">
            <Link to="/profile" className="flex items-center gap-3 group min-w-0" title={user?.display_name || user?.username}>
              {user?.avatar ? (
                <img src={getMediaUrl(user.avatar)} alt="" className="w-9 h-9 rounded-full object-cover border border-white/15 group-hover:border-white/40 transition-colors shrink-0" />
              ) : (
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#09090b] font-bold text-sm shrink-0"
                  style={{ background: 'var(--color-accent)' }}
                >
                  {user?.username?.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="hidden lg:block flex-1 min-w-0">
                <p className="text-zinc-100 font-semibold text-sm truncate">{user?.display_name || user?.username}</p>
                <p className="text-zinc-500 text-xs truncate">@{user?.username}</p>
              </div>
            </Link>
            <button onClick={handleLogout} className="p-2 text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-xl transition-colors" title={t('common.logout')}>
              <LogoutIcon className="w-5 h-5" />
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 w-full min-w-0 relative pb-[calc(5.75rem+env(safe-area-inset-bottom))] md:pb-10 pt-[calc(5rem+env(safe-area-inset-top))] md:pt-8 px-0 sm:px-4 md:px-6 lg:px-8">
          <div className="max-w-2xl lg:max-w-3xl mx-auto h-full">
            <Outlet />
          </div>
        </main>

        {/* Mobile Bottom Navigation (5 clean thumb-friendly tabs) */}
        {!location.pathname.startsWith('/chat/') && (
        <nav
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 px-1.5 pt-2 bg-[#0e0e11]/92 backdrop-blur-xl border-t border-white/[0.08] grid grid-cols-5 items-center"
          style={{ paddingBottom: 'max(0.6rem, env(safe-area-inset-bottom))' }}
        >
          {mobileNavItems.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === '/'}
              className="relative flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl transition-all duration-200 active:scale-95"
            >
              {({ isActive }) => (
                <>
                  <div
                    className="relative px-3 py-1 rounded-full transition-colors"
                    style={isActive ? { background: 'var(--color-accent-light)', color: 'var(--color-accent)' } : { color: '#71717a' }}
                  >
                    <Icon className="w-5 h-5" />
                    {path === '/chat' && totalUnread > 0 && (
                      <span className="absolute -top-0.5 right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center border border-[#0e0e11]">
                        {totalUnread > 99 ? '99+' : totalUnread}
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[10px] leading-tight ${isActive ? 'font-semibold' : 'font-medium text-zinc-500'}`}
                    style={isActive ? { color: 'var(--color-accent)' } : undefined}
                  >
                    {label}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        )}

        <IosInstallPrompt />
        <NotificationCenterModal
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          onUnreadChange={(next) => mutateNotifs((prev) => ({ ...(prev || {}), unreadCount: next }), false)}
        />
        <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
        <AppLockGate />
      </div>
    </div>
  );
}

function ChatIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a.75.75 0 01-.817-.183.75.75 0 01-.183-.817A5.972 5.972 0 014.5 17.555C2.378 15.655 1.5 13.9 1.5 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
    </svg>
  );
}

function HomeIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12l8.954-8.955a1.126 1.126 0 011.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
    </svg>
  );
}

function RingIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.75l2.25-2.25L12 2.25 9.75 4.5 12 6.75z" />
      <circle cx="12" cy="14" r="6.5" strokeWidth={1.7} />
    </svg>
  );
}

function ChartIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
    </svg>
  );
}

function UserIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
    </svg>
  );
}

function ClockIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

function LogoutIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
    </svg>
  );
}
