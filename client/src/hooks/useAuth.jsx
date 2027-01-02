import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { apiPost, apiGet } from './useApi';

const AuthContext = createContext(null);

// Proactively refresh the 15-minute access_token every 11 minutes so private /uploads media
// tags never hit 401 while keeping refresh_token strictly scoped to path='/api/auth'.
const PROACTIVE_REFRESH_MS = 11 * 60 * 1000;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const lastRefreshAtRef = useRef(Date.now());

  const silentRefresh = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include'
      });
      if (res.ok) {
        lastRefreshAtRef.current = Date.now();
      }
    } catch {
      // Network offline — next API call will retry refresh cleanly
    }
  }, []);

  // Check auth status on mount
  useEffect(() => {
    checkAuth();
  }, []);

  const checkAuth = async () => {
    try {
      const data = await apiGet('/api/auth/me');
      setUser(data.user);
      lastRefreshAtRef.current = Date.now();
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  // Keep access_token warm while user is signed in
  useEffect(() => {
    if (!user?.id) return;

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        silentRefresh();
      }
    }, PROACTIVE_REFRESH_MS);

    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefreshAtRef.current >= PROACTIVE_REFRESH_MS) {
        silentRefresh();
      }
    };

    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user?.id, silentRefresh]);

  const login = useCallback(async (username, password) => {
    const data = await apiPost('/api/auth/login', { username, password });
    lastRefreshAtRef.current = Date.now();
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiPost('/api/auth/logout', {});
    } catch {
      // Continue with logout even if request fails
    }
    setUser(null);
  }, []);

  const updateUser = useCallback((updates) => {
    setUser((prev) => (prev ? { ...prev, ...updates } : null));
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, updateUser, checkAuth }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
