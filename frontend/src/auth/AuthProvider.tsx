import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, onUnauthorized } from '../lib/api';
import type { Role, User } from '../lib/types';

interface AuthState {
  user: User | null;
  loading: boolean;
  error: ApiError | null;
  expired: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (...roles: Role[]) => boolean;
  retry: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [expired, setExpired] = useState(false);

  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => (await api<{ user: User | null }>('/auth/me')).user,
    retry: 1,
    staleTime: 60_000,
  });

  // Drops every cached record except the 'me' query itself (which this provider
  // observes), so no data from one session is ever shown in the next.
  const dropData = useCallback(() => qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' }), [qc]);

  // Any 401 from the API means the session ended (idle timeout, sign-out elsewhere, disabled account).
  useEffect(
    () =>
      onUnauthorized(() => {
        setExpired(true);
        dropData();
        qc.setQueryData(['me'], null);
      }),
    [qc, dropData],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api<{ user: User }>('/auth/login', { method: 'POST', body: { email, password } });
      dropData();
      qc.setQueryData(['me'], res.user);
      setExpired(false);
    },
    [qc, dropData],
  );

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    dropData();
    qc.setQueryData(['me'], null);
    setExpired(false);
  }, [qc, dropData]);

  const value = useMemo<AuthState>(() => {
    const user = me.data ?? null;
    return {
      user,
      loading: me.isPending,
      error: me.error instanceof ApiError ? me.error : null,
      expired,
      login,
      logout,
      can: (...roles) => !!user && roles.includes(user.role),
      retry: () => void me.refetch(),
    };
  }, [me.data, me.isPending, me.error, expired, login, logout, me]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
