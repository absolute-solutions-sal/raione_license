import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import type {
  AuditEntry,
  Contact,
  ContactInput,
  EmailLogEntry,
  License,
  LicenseInput,
  ManagedUser,
  Product,
  ProductInput,
  ReminderSettings,
  ReminderSettingsResponse,
  RenewalRecord,
  Role,
} from './types';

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
    onSuccess: () => invalidate('licenses', 'products', 'audit'),
  });
}

export function useDeleteLicense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/licenses/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => invalidate('licenses', 'products', 'audit'),
  });
}

export interface RenewBody {
  renewedOn?: string;
  nextRenewalDate?: string | null;
  amount?: number | null;
  note?: string | null;
}

export function useRenewLicense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: RenewBody }) =>
      api<{ license: License; renewal: RenewalRecord }>(`/licenses/${encodeURIComponent(id)}/renew`, { method: 'POST', body }),
    onSuccess: () => invalidate('licenses', 'audit', 'renewals', 'recent-renewals'),
  });
}

export function useLicenseRenewals(id: string | null | undefined) {
  return useQuery({
    queryKey: ['renewals', id],
    enabled: !!id,
    queryFn: () => api<{ renewals: RenewalRecord[] }>(`/licenses/${encodeURIComponent(id!)}/renewals`).then((r) => r.renewals),
  });
}

export function useRecentRenewals(limit = 8) {
  return useQuery({
    queryKey: ['recent-renewals', limit],
    queryFn: () => api<{ renewals: RenewalRecord[] }>(`/renewals?limit=${limit}`).then((r) => r.renewals),
    staleTime: 30_000,
  });
}

export function useSendReminder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; to: string[]; cc: string[]; message: string | null }) =>
      api<{ ok: true }>(`/licenses/${encodeURIComponent(id)}/remind`, { method: 'POST', body }),
    onSuccess: () => invalidate('email-log', 'audit'),
  });
}

/* ---------- contacts ---------- */

export function useContacts() {
  return useQuery({
    queryKey: ['contacts'],
    queryFn: () => api<{ contacts: Contact[] }>('/contacts').then((r) => r.contacts),
    staleTime: 30_000,
  });
}

export function useSaveContact() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ContactInput }) =>
      id
        ? api<{ contact: Contact }>(`/contacts/${encodeURIComponent(id)}`, { method: 'PUT', body: input })
        : api<{ contact: Contact }>('/contacts', { method: 'POST', body: input }),
    onSuccess: () => invalidate('contacts', 'licenses', 'audit'),
  });
}

export function useDeleteContact() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/contacts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => invalidate('contacts', 'audit'),
  });
}

/* ---------- products ---------- */

export function useProducts() {
  return useQuery({
    queryKey: ['products'],
    queryFn: () => api<{ products: Product[] }>('/products').then((r) => r.products),
    staleTime: 30_000,
  });
}

export function useSaveProduct() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ProductInput }) =>
      id
        ? api<{ product: Product }>(`/products/${encodeURIComponent(id)}`, { method: 'PUT', body: input })
        : api<{ product: Product }>('/products', { method: 'POST', body: input }),
    onSuccess: () => invalidate('products', 'licenses', 'audit'),
  });
}

export function useDeleteProduct() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => invalidate('products', 'audit'),
  });
}

/* ---------- reminder settings & e-mail ---------- */

export function useReminderSettings(enabled = true) {
  return useQuery({
    queryKey: ['reminder-settings'],
    enabled,
    queryFn: () => api<ReminderSettingsResponse>('/settings/reminders'),
  });
}

export function useSaveReminderSettings() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (settings: ReminderSettings) => api<{ settings: ReminderSettings }>('/settings/reminders', { method: 'PUT', body: settings }),
    onSuccess: () => invalidate('reminder-settings', 'audit'),
  });
}

export function useSendTestEmail() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () => api<{ ok: true }>('/settings/reminders/test', { method: 'POST', body: {} }),
    onSuccess: () => invalidate('email-log', 'audit'),
  });
}

export function useRunReminders() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () => api<{ status: string; count: number }>('/settings/reminders/run', { method: 'POST', body: {} }),
    onSuccess: () => invalidate('email-log', 'audit', 'reminder-settings'),
  });
}

export function useEmailLog() {
  return useQuery({
    queryKey: ['email-log'],
    queryFn: () => api<{ entries: EmailLogEntry[] }>('/settings/email-log?limit=30').then((r) => r.entries),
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
