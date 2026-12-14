import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { AtSign, BookUser, KeyRound, Pencil, Phone, Plus, Search, Trash2, UserRound } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { ApiError } from '../lib/api';
import { fmtDate, inDays, money } from '../lib/format';
import { monthlyValue, nextRenewal, primaryCurrency, startOfToday, type Renewal } from '../lib/licenses';
import { useContacts, useDeleteContact, useLicenses } from '../lib/queries';
import type { Contact } from '../lib/types';
import { ContactFormModal } from '../components/Contacts';
import { ConfirmDialog } from '../components/Modal';
import { RowAction } from '../components/LicenseActions';
import { useToast } from '../components/Toast';
import { Card, EmptyState, PageHeader, cx } from '../components/ui';
import { LoadError, PageSkeleton } from './shared';

interface Stats {
  monthly: number;
  next: Renewal | null;
}

export function ContactsPage() {
  const contacts = useContacts();
  const licenses = useLicenses();
  const { can } = useAuth();
  const canEdit = can('admin', 'editor');
  const del = useDeleteContact();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Contact | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<Contact | null>(null);

  const currency = primaryCurrency(licenses.data ?? []);

  /** Income per month and the next renewal for each contact, from its active licenses. */
  const stats = useMemo(() => {
    const today = startOfToday();
    const map = new Map<string, Stats>();
    for (const l of licenses.data ?? []) {
      if (!l.contactId) continue;
      const s = map.get(l.contactId) ?? { monthly: 0, next: null };
      if (l.currency === currency) s.monthly += monthlyValue(l);
      const r = l.status === 'active' ? nextRenewal(l, today) : null;
      if (r && (!s.next || r.days < s.next.days)) s.next = r;
      map.set(l.contactId, s);
    }
    return map;
  }, [licenses.data, currency]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = contacts.data ?? [];
    if (!q) return list;
    return list.filter((c) => [c.name, c.contactPerson, c.email, c.phone, c.notes].filter(Boolean).join(' ').toLowerCase().includes(q));
  }, [contacts.data, query]);

  if (contacts.isPending) return <PageSkeleton />;
  if (contacts.error || !contacts.data) return <LoadError error={contacts.error} onRetry={() => void contacts.refetch()} />;

  const openForm = (c: Contact | null) => {
    setEditing(c);
    setFormOpen(true);
  };

  const doDelete = async () => {
    if (!deleting) return;
    try {
      await del.mutateAsync(deleting.id);
      toast({ tone: 'success', title: 'Contact deleted', message: deleting.name });
      setDeleting(null);
    } catch (err) {
      toast({ tone: 'error', title: 'Could not delete', message: err instanceof ApiError ? err.message : undefined });
    }
  };

  return (
    <>
      <PageHeader
        title="Contacts"
        subtitle="The clients you sell to. Choose one when you add a sold license."
        actions={
          canEdit && (
            <button className="btn btn-primary" onClick={() => openForm(null)}>
              <Plus className="size-4" /> Add contact
            </button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <input className="input pl-9" placeholder="Search name, person, e-mail, phone…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search contacts" />
        </div>
        <p className="text-xs text-fg-subtle" aria-live="polite">
          {shown.length} of {contacts.data.length} contact{contacts.data.length === 1 ? '' : 's'}
        </p>
      </div>

      {shown.length === 0 ? (
        <Card>
          <EmptyState icon={BookUser} title={contacts.data.length ? 'No contacts match' : 'No contacts yet'}>
            {contacts.data.length ? 'Try a different search.' : canEdit ? 'Add the clients you sell licenses to.' : 'Nobody has added a client yet.'}
          </EmptyState>
        </Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence initial={false}>
            {shown.map((c, i) => {
              const s = stats.get(c.id);
              return (
                <motion.li
                  key={c.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i * 0.03, 0.3) } }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  className="glass group flex flex-col rounded-2xl p-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-blue/25 to-brand-violet/20 text-sm font-semibold text-fg" aria-hidden>
                      {initials(c.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-fg" title={c.name}>
                        {c.name}
                      </p>
                      <p className="flex items-center gap-1.5 truncate text-xs text-fg-subtle">
                        <UserRound className="size-3.5 shrink-0" aria-hidden />
                        {c.contactPerson || 'No contact person'}
                      </p>
                    </div>
                    {canEdit && (
                      <div className="-mr-1 -mt-1 flex shrink-0 opacity-100 transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
                        <RowAction label={`Edit ${c.name}`} onClick={() => openForm(c)}>
                          <Pencil className="size-4" />
                        </RowAction>
                        {c.licenseCount === 0 && (
                          <RowAction label={`Delete ${c.name}`} onClick={() => setDeleting(c)} tone="danger">
                            <Trash2 className="size-4" />
                          </RowAction>
                        )}
                      </div>
                    )}
                  </div>

                  <dl className="mt-3 space-y-1.5 text-sm">
                    <div className="flex items-center gap-2 text-fg-muted">
                      <dt>
                        <AtSign className="size-3.5 text-fg-subtle" aria-label="E-mail" />
                      </dt>
                      <dd className="min-w-0 truncate">
                        {c.email ? (
                          <a href={`mailto:${c.email}`} className="text-fg underline-offset-2 hover:underline">
                            {c.email}
                          </a>
                        ) : (
                          <span className="text-fg-subtle">No e-mail</span>
                        )}
                      </dd>
                    </div>
                    <div className="flex items-center gap-2 text-fg-muted">
                      <dt>
                        <Phone className="size-3.5 text-fg-subtle" aria-label="Phone" />
                      </dt>
                      <dd className="tabular min-w-0 truncate">{c.phone ? <a href={`tel:${c.phone.replace(/[^0-9+]/g, '')}`} className="text-fg hover:underline">{c.phone}</a> : <span className="text-fg-subtle">No phone</span>}</dd>
                    </div>
                  </dl>

                  {c.notes && <p className="mt-2 line-clamp-2 text-xs text-fg-subtle">{c.notes}</p>}

                  <div className="min-h-3 flex-1" aria-hidden />
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.06] pt-3 text-xs">
                    <Link
                      to={`/licenses?contact=${encodeURIComponent(c.id)}`}
                      className={cx('inline-flex items-center gap-1.5 font-medium', c.licenseCount ? 'text-fg hover:text-brand-blue' : 'pointer-events-none text-fg-subtle')}
                      aria-disabled={!c.licenseCount}
                      tabIndex={c.licenseCount ? undefined : -1}
                    >
                      <KeyRound className="size-3.5" aria-hidden />
                      {c.licenseCount} license{c.licenseCount === 1 ? '' : 's'}
                    </Link>
                    {!!s?.monthly && <span className="tabular text-fg-muted">{money(s.monthly, currency)}/mo</span>}
                    {s?.next && (
                      <span className={cx('ml-auto', s.next.overdue ? 'text-critical' : s.next.days <= 7 ? 'text-warning' : 'text-fg-subtle')}>
                        {s.next.overdue ? 'Overdue · ' : 'Renews '}
                        {fmtDate(s.next.date)}
                        {!s.next.overdue && s.next.days <= 30 ? ` (${inDays(s.next.days)})` : ''}
                      </span>
                    )}
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <ContactFormModal open={formOpen} onClose={() => setFormOpen(false)} contact={editing} readOnly={!canEdit} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => void doDelete()} title="Delete contact?" busy={del.isPending}>
        <strong className="text-fg">{deleting?.name}</strong> will be removed from your contacts. A copy is kept in the activity log.
      </ConfirmDialog>
    </>
  );
}

function initials(name: string): string {
  const parts = name
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '·';
}
