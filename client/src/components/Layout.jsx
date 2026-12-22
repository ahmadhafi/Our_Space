import { useEffect } from 'react';
import { Outlet, NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import useSWR from 'swr';
import { apiGet } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { updateAppBadge } from '../utils/badging';
import IosInstallPrompt from './IosInstallPrompt';

const getMediaUrl = (path) => {
  if (!path) return '';
  if (path.startsWith('http')) return path;
  return `/uploads/${path}`;
};

export default function Layout() {
  const { user, logout } = useAuth();
  const { initTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  // Initialize theme only when user or theme preferences change
  useEffect(() => {
    if (user) {
      initTheme(user);
    }
  }, [user?.id, user?.theme_preset, user?.accent_color, user?.bg_color]);

  // Poll unread chat messages for badging & notification counters (every 4 seconds)
  const { data: chatData } = useSWR(user ? '/api/chat' : null, apiGet, {
    refreshInterval: 4000,
    revalidateOnFocus: true
  });

  const totalUnread = (chatData?.chats || []).reduce(
    (sum, c) => sum + (parseInt(c.unread_count, 10) || 0),
    0
  );

  // Sync PWA App Icon Badge on home screen (iOS 16.4+ and Android)
  useEffect(() => {
    updateAppBadge(totalUnread);
  }, [totalUnread]);

  // Update or clear badge when app gains focus / returns from background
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

  // Push subscription sync (runs once per user login, ensures phone is registered on server)
  useEffect(() => {
    if (user && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      if ('serviceWorker' in navigator && 'PushManager' in window) {
        navigator.serviceWorker.ready.then(async (reg) => {
          try {
            const { apiGet: fetchVapid, apiPost: sendSub } = await import('../hooks/useApi');
            let sub = await reg.pushManager.getSubscription();
            
            // If permission is granted but no PushSubscription exists on phone, create one using active VAPID key
            if (!sub) {
              const { publicKey } = await fetchVapid('/api/push/vapid-public-key');
              if (publicKey) {
                const padding = '='.repeat((4 - (publicKey.length % 4)) % 4);
                const base64 = (publicKey + padding).replace(/-/g, '+').replace(/_/g, '/');
                const rawData = window.atob(base64);
                const keyArray = new Uint8Array(rawData.length);
                for (let i = 0; i < rawData.length; ++i) keyArray[i] = rawData.charCodeAt(i);

                sub = await reg.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: keyArray
                });
              }
            }

            if (sub) {
              await sendSub('/api/push/subscribe', sub).catch(() => {});
            }
          } catch (e) {
            console.warn('Push sync note:', e);
          }
        });
      }
    }
  }, [user?.id]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    { path: '/', label: 'Feed', icon: HomeIcon },
    { path: '/chat', label: 'Chat', icon: ChatIcon },
    { path: '/finance', label: 'Finance', icon: ChartIcon },
    { path: '/activity', label: 'Activity', icon: ClockIcon },
    { path: '/profile', label: 'Profile', icon: UserIcon }
  ];

  return (
    <div className="min-h-screen bg-black flex justify-center w-full">
      <div className="w-full max-w-7xl bg-black min-h-screen relative flex flex-col md:flex-row shadow-2xl">
        
        {/* Mobile Top App Bar */}
        {!location.pathname.startsWith('/chat/') && (
        <header 
          className="md:hidden fixed top-0 left-0 right-0 z-40 px-4 pb-3 flex items-center justify-between bg-black/80 backdrop-blur-xl border-b border-white/10"
          style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
        >
          <div className="flex items-center gap-3">
            <Link to="/profile" className="flex items-center gap-2 active:scale-95 transition-transform">
              {user?.avatar ? (
                <img src={getMediaUrl(user.avatar)} alt="" className="w-9 h-9 rounded-full object-cover border border-white/20" />
              ) : (
                <div className="w-9 h-9 rounded-full flex items-center justify-center text-black font-bold text-sm bg-white">
                  {user?.username?.charAt(0).toUpperCase()}
                </div>
              )}
            </Link>
            <div>
              <h1 className="text-white font-bold text-base leading-tight">Our Space</h1>
              <p className="text-gray-400 text-[10px]">Private & Shared Moments</p>
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <Link
              to="/chat"
              className="relative min-w-[40px] min-h-[40px] flex items-center justify-center bg-[#1e1e1e]/90 rounded-full text-white hover:bg-white/20 active:scale-95 transition-all border border-white/10"
              aria-label="Chats"
            >
              <ChatIcon className="w-5 h-5" />
              {totalUnread > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-black flex items-center justify-center shadow-lg border border-black">
                  {totalUnread > 99 ? '99+' : totalUnread}
                </span>
              )}
            </Link>
            <button
              onClick={handleLogout}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-[#1e1e1e]/90 rounded-full text-gray-400 hover:text-red-400 hover:bg-white/10 active:scale-95 transition-all border border-white/10"
              title="Logout"
              aria-label="Logout"
            >
              <LogoutIcon className="w-5 h-5" />
            </button>
          </div>
        </header>
        )}

        {/* Tablet (Icon Rail) & Desktop (Full) Sidebar Navigation */}
        <aside className="hidden md:flex flex-col md:w-20 lg:w-64 md:px-3 lg:px-6 py-6 border-r border-[#222] bg-[#0a0a0a] h-screen sticky top-0 shrink-0 transition-all">
          <div className="flex items-center md:justify-center lg:justify-start gap-3 mb-8">
            <img src="/app-icon.jpg" alt="Our Space" className="w-9 h-9 rounded-xl border border-white/10 shadow-md shrink-0" />
            <div className="hidden lg:block">
              <h1 className="text-white font-bold text-lg leading-tight">Our Space</h1>
              <p className="text-gray-500 text-xs">Private Couples App</p>
            </div>
          </div>

          <nav className="space-y-2 flex-1">
            {navItems.map(({ path, label, icon: Icon }) => (
              <NavLink
                key={path}
                to={path}
                end={path === '/'}
                title={label}
                className={({ isActive }) =>
                  `relative flex items-center md:justify-center lg:justify-between md:px-0 lg:px-4 py-3 rounded-2xl font-semibold transition-all duration-200 ${
                    isActive
                      ? 'bg-white text-black shadow-lg shadow-white/5'
                      : 'text-gray-400 hover:text-white hover:bg-[#141414]'
                  }`
                }
              >
                <div className="flex items-center gap-4">
                  <Icon className="w-6 h-6 shrink-0" />
                  <span className="hidden lg:inline text-sm">{label}</span>
                </div>
                {path === '/chat' && totalUnread > 0 && (
                  <span className="md:absolute md:top-1.5 md:right-2 lg:static px-1.5 lg:px-2 py-0.5 rounded-full bg-red-500 text-white text-[10px] lg:text-xs font-bold shadow-md">
                    {totalUnread > 99 ? '99+' : totalUnread}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="mt-auto pt-6 border-t border-[#333] flex md:flex-col lg:flex-row items-center justify-between gap-3">
            <Link to="/profile" className="flex items-center gap-3 group min-w-0" title={user?.display_name || user?.username}>
              {user?.avatar ? (
                <img src={getMediaUrl(user.avatar)} alt="" className="w-10 h-10 rounded-full object-cover border-2 border-transparent group-hover:border-white transition-colors shrink-0" />
              ) : (
                <div className="w-10 h-10 rounded-full flex items-center justify-center text-black font-bold bg-white shrink-0">
                  {user?.username?.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="hidden lg:block flex-1 min-w-0">
                <p className="text-white font-bold text-sm truncate">{user?.display_name || user?.username}</p>
                <p className="text-gray-500 text-xs truncate">@{user?.username}</p>
              </div>
            </Link>
            <button onClick={handleLogout} className="p-2 text-gray-500 hover:text-red-400 hover:bg-white/10 rounded-full transition-colors" title="Logout">
              <LogoutIcon className="w-5 h-5" />
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 w-full min-w-0 relative pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8 pt-[calc(4.5rem+env(safe-area-inset-top))] md:pt-8 px-0 sm:px-4 md:px-6 lg:px-8">
          <div className="max-w-2xl lg:max-w-3xl mx-auto h-full">
            <Outlet />
          </div>
        </main>

        {/* Mobile Bottom Navigation (5 equal-width labeled tap zones) */}
        {!location.pathname.startsWith('/chat/') && (
        <nav
          className="md:hidden fixed bottom-0 left-0 right-0 z-50 px-2 pt-2 bg-black/90 backdrop-blur-xl border-t border-white/10 grid grid-cols-5 items-center"
          style={{ paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom))' }}
        >
          {navItems.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === '/'}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-all duration-200 active:scale-95 ${
                  isActive ? 'text-[#FFFC00]' : 'text-gray-500 hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div className={`relative p-1 rounded-xl transition-colors ${isActive ? 'bg-[#FFFC00]/10' : ''}`}>
                    <Icon className="w-6 h-6" />
                    {path === '/chat' && totalUnread > 0 && (
                      <span className="absolute -top-1 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-black flex items-center justify-center shadow-lg border-2 border-black">
                        {totalUnread > 99 ? '99+' : totalUnread}
                      </span>
                    )}
                  </div>
                  <span className={`text-[10px] leading-tight ${isActive ? 'font-bold text-[#FFFC00]' : 'font-medium text-gray-500'}`}>
                    {label}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        )}

        {/* iOS PWA Installation Modal (On-demand only) */}
        <IosInstallPrompt />

      </div>
    </div>
  );
}

function ChatIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a.75.75 0 01-.817-.183.75.75 0 01-.183-.817A5.972 5.972 0 014.5 17.555C2.378 15.655 1.5 13.9 1.5 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
    </svg>
  );
}

function HomeIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12l8.954-8.955a1.126 1.126 0 011.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
    </svg>
  );
}

function ChartIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
    </svg>
  );
}

function UserIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
    </svg>
  );
}

function ClockIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

function LogoutIcon({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
    </svg>
  );
}
