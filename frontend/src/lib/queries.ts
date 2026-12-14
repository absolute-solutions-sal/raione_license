import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import type { AuditEntry, License, LicenseInput, ManagedUser, Role } from './types';

export function useLicenses() {
  return useQuery({
    queryKey: ['licenses'],
    queryFn: () => api<{ licenses: License[] }>('/licenses').then((r) => r.licenses),
    staleTime: 30_000,
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return (...keys: string[]) => Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export function useSaveLicense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: LicenseInput }) =>
      id
        ? api<{ license: License }>(`/licenses/${encodeURIComponent(id)}`, { method: 'PUT', body: input })
        : api<{ license: License }>('/licenses', { method: 'POST', body: input }),
    onSuccess: () => invalidate('licenses', 'audit'),
  });
}

export function useDeleteLicense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/licenses/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => invalidate('licenses', 'audit'),
  });
}

export function useRenewLicense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api<{ license: License }>(`/licenses/${encodeURIComponent(id)}/renew`, { method: 'POST' }),
    onSuccess: () => invalidate('licenses', 'audit'),
  });
}

export function useUsers() {
  return useQuery({
    queryKey: ['users'],
    queryFn: () => api<{ users: ManagedUser[] }>('/users').then((r) => r.users),
  });
}

export function useCreateUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { email: string; name: string; role: Role; password: string }) =>
      api<{ user: ManagedUser }>('/users', { method: 'POST', body: input }),
    onSuccess: () => invalidate('users', 'audit'),
  });
}

export function useUpdateUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string; name?: string; role?: Role; isActive?: boolean; password?: string }) =>
      api<{ user: ManagedUser }>(`/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch }),
    onSuccess: () => invalidate('users', 'audit'),
  });
}

export function useAudit() {
  return useInfiniteQuery({
    queryKey: ['audit'],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) =>
      api<{ entries: AuditEntry[]; nextBefore: number | null }>(`/audit?limit=50${pageParam ? `&before=${pageParam}` : ''}`),
    getNextPageParam: (last) => last.nextBefore,
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      api<void>('/auth/password', { method: 'POST', body: input }),
  });
}
