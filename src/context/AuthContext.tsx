import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { apiRequest, getMemoryAccessToken, setMemoryAccessToken } from '../lib/api';
import type { NotificationItem, PublicUser, StudentProfile } from '../types/hostel';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'error' | 'warning';
}

interface AuthContextValue {
  user: PublicUser | null;
  studentProfile: StudentProfile | null;
  loading: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: Record<string, unknown>) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  notifications: NotificationItem[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('aegisdorm_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'light';
  });

  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('aegisdorm_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const refreshNotifications = useCallback(async () => {
    try {
      const data = await apiRequest<{ notifications: NotificationItem[] }>('/api/ops/notifications');
      setNotifications(data.notifications);
    } catch {
      // Ignore unauthenticated state
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest<{
        authenticated: boolean;
        user: PublicUser | null;
        studentProfile: StudentProfile | null;
        accessToken?: string;
      }>('/api/auth/session', { retryOn401: false });
      if (data.authenticated && data.user) {
        if (data.accessToken) setMemoryAccessToken(data.accessToken);
        setUser(data.user);
        setStudentProfile(data.studentProfile);
      } else {
        setUser(null);
        setStudentProfile(null);
      }
    } catch {
      setUser(null);
      setStudentProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Real-time Socket.IO connection for authenticated notifications
  useEffect(() => {
    if (!user) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setNotifications([]);
      return;
    }

    refreshNotifications();

    const socket = io({
      path: '/socket.io',
      withCredentials: true,
      auth: { token: getMemoryAccessToken() || undefined },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;

    socket.on('notification:new', (notif: NotificationItem) => {
      setNotifications((prev) => {
        if (prev.some((n) => n.id === notif.id)) return prev;
        return [notif, ...prev];
      });
      pushToast({
        title: notif.title,
        description: notif.message,
        variant: notif.type === 'ALERT' ? 'error' : notif.type === 'WARNING' ? 'warning' : notif.type === 'SUCCESS' ? 'success' : 'info',
      });
    });

    socket.on('connect', () => {
      refreshNotifications();
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user, refreshNotifications, pushToast]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await apiRequest<{
        user: PublicUser;
        studentProfile: StudentProfile | null;
        accessToken: string;
      }>('/api/auth/login', {
        method: 'POST',
        body: { email, password },
        retryOn401: false,
      });
      setMemoryAccessToken(data.accessToken);
      setUser(data.user);
      setStudentProfile(data.studentProfile);
      pushToast({
        title: `Signed in as ${data.user.fullName}`,
        description: `Role: ${data.user.role.replace('_', ' ')}`,
        variant: 'success',
      });
    },
    [pushToast]
  );

  const register = useCallback(
    async (payload: Record<string, unknown>) => {
      const data = await apiRequest<{
        user: PublicUser;
        studentProfile: StudentProfile | null;
        accessToken: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: payload,
        retryOn401: false,
      });
      setMemoryAccessToken(data.accessToken);
      setUser(data.user);
      setStudentProfile(data.studentProfile);
      pushToast({
        title: 'Registration complete',
        description: `Welcome to AegisDorm, ${data.user.fullName}.`,
        variant: 'success',
      });
    },
    [pushToast]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', retryOn401: false });
    } catch {
      // Proceed clearing local state regardless
    }
    setMemoryAccessToken(null);
    setUser(null);
    setStudentProfile(null);
    setNotifications([]);
    pushToast({ title: 'Signed out', variant: 'info' });
  }, [pushToast]);

  const markNotificationRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    await apiRequest(`/api/ops/notifications/${id}/read`, { method: 'PATCH' });
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await apiRequest('/api/ops/notifications/read-all', { method: 'POST' });
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <AuthContext.Provider
      value={{
        user,
        studentProfile,
        loading,
        theme,
        toggleTheme,
        login,
        register,
        logout,
        refreshUser,
        notifications,
        unreadCount,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        toasts,
        pushToast,
        dismissToast,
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
