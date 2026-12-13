import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authApi, extractErrorMessage, systemApi } from '../api/client';
import { SystemHealth, User } from '../types';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  health: SystemHealth | null;
  theme: 'dark' | 'light';
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], message: string) => void;
  dismissToast: (id: string) => void;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  loginDemo: () => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  refreshHealth: () => Promise<SystemHealth | null>;
  setTheme: (theme: 'dark' | 'light') => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [theme, setThemeState] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('patchtrail_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const applyThemeClass = useCallback((nextTheme: 'dark' | 'light') => {
    const html = document.documentElement;
    if (nextTheme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
    localStorage.setItem('patchtrail_theme', nextTheme);
  }, []);

  useEffect(() => {
    applyThemeClass(theme);
  }, [theme, applyThemeClass]);

  const notify = useCallback((type: ToastMessage['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('patchtrail_token');
    if (!token) {
      setUser(null);
      return;
    }
    try {
      const me = await authApi.me();
      setUser(me);
      if (me.preferences?.theme) {
        setThemeState(me.preferences.theme);
      }
    } catch {
      localStorage.removeItem('patchtrail_token');
      setUser(null);
    }
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const h = await systemApi.health();
      setHealth(h);
      return h;
    } catch {
      setHealth(null);
      return null;
    }
  }, []);

  useEffect(() => {
    Promise.all([refreshUser(), refreshHealth()]).finally(() => setLoading(false));
  }, [refreshUser, refreshHealth]);

  const login = async (email: string, password: string) => {
    const res = await authApi.login({ email, password });
    localStorage.setItem('patchtrail_token', res.token);
    setUser(res.user);
    if (res.user.preferences?.theme) {
      setThemeState(res.user.preferences.theme);
    }
    notify('success', `Welcome back, ${res.user.name}`);
  };

  const register = async (name: string, email: string, password: string) => {
    const res = await authApi.register({ name, email, password });
    localStorage.setItem('patchtrail_token', res.token);
    setUser(res.user);
    notify('success', 'PatchTrail account created');
  };

  const loginDemo = async () => {
    try {
      const res = await authApi.demoLogin();
      localStorage.setItem('patchtrail_token', res.token);
      setUser(res.user);
      notify('info', 'Signed into Demo Workspace (demo@patchtrail.dev)');
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Failed to start demo session'));
      throw err;
    }
  };

  const logout = () => {
    localStorage.removeItem('patchtrail_token');
    setUser(null);
    notify('info', 'Signed out');
  };

  const setTheme = (nextTheme: 'dark' | 'light') => {
    setThemeState(nextTheme);
    applyThemeClass(nextTheme);
    if (user) {
      authApi.updateProfile({ theme: nextTheme }).catch(() => null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        health,
        theme,
        toasts,
        notify,
        dismissToast,
        login,
        register,
        loginDemo,
        logout,
        refreshUser,
        refreshHealth,
        setTheme,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
