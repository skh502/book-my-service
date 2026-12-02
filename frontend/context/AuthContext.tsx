'use client';

import { useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { api, setCsrfToken, setUnauthorizedHandler } from '@/lib/api';
import type { Role, SessionData, User } from '@/lib/types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function dashboardPath(role: Role): string {
  return role === 'ADMIN' ? '/admin' : '/dashboard';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const userRef = useRef<User | null>(null);

  const updateUser = useCallback((next: User | null) => {
    userRef.current = next;
    setUser(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    try {
      localStorage.removeItem('bms_token');
      localStorage.removeItem('bms_user');
    } catch {}
    api
      .get<User>('/auth/me')
      .then((me) => {
        if (!cancelled) updateUser(me);
      })
      .catch(() => {
        if (!cancelled) updateUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [updateUser]);

  // The session is gone and could not be refreshed: clear state, go to /login
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (!userRef.current) return; // not logged in, route guards handle it
      setCsrfToken(null);
      updateUser(null);
      router.replace('/login');
    });
    return () => setUnauthorizedHandler(null);
  }, [router, updateUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await api.post<SessionData>('/auth/login', {
        email,
        password,
      });
      setCsrfToken(data.csrf_token);
      updateUser(data.user);
      return data.user;
    },
    [updateUser],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Even if the request fails, drop the local session
    }
    setCsrfToken(null);
    updateUser(null);
    router.replace('/login');
  }, [router, updateUser]);

  const value = useMemo(
    () => ({ user, loading, login, logout }),
    [user, loading, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
