import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  BookUser,
  CalendarCheck,
  ChevronsUpDown,
  Download,
  Inbox,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { ApiError } from '../lib/api';
import { downloadText, licensesToCsv } from '../lib/csv';
import { fmtDate, money } from '../lib/format';
import {
  FLAG_INFO,
  attentionFlags,
  canRenew,
  contactDetails,
  monthlyValue,
  nextRenewal,
  parseIsoDate,
  primaryCurrency,
  startOfToday,
  toIsoDate,
  type Flag,
} from '../lib/licenses';
import { useDeleteLicense, useLicenses } from '../lib/queries';
import { CYCLE_LABEL, DIRECTION_LABEL, PRICING_LABEL, STATUS_LABEL, type BillingCycle, type Direction, type License, type LicenseStatus, type PricingStatus } from '../lib/types';
import { LicenseForm } from '../components/LicenseForm';
import { RenewDialog, RowAction, SendReminderDialog } from '../components/LicenseActions';
import { ConfirmDialog } from '../components/Modal';
import { useToast } from '../components/Toast';
import { Card, DirectionTag, EmptyState, LifecycleBadge, PageHeader, PricingBadge, UrgencyBadge, cx } from '../components/ui';
import { LoadError, PageSkeleton } from './shared';

type Tab = 'all' | Direction;
type SortKey = 'name' | 'product' | 'amount' | 'monthly' | 'renewal';

const TABS: { key: Tab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'incoming', label: DIRECTION_LABEL.incoming },
  { key: 'outgoing', label: DIRECTION_LABEL.outgoing },
];

export function LicensesPage() {
  const { data: licenses, isPending, error, refetch } = useLicenses();
  const { can } = useAuth();
  const canEdit = can('admin', 'editor');
  const toast = useToast();
  const [params, setParams] = useSearchParams();

  const tab = (['incoming', 'outgoing'].includes(params.get('dir') ?? '') ? params.get('dir') : 'all') as Tab;
  const flag = (params.get('flag') ?? '') as Flag | '';
  const contactFilter = params.get('contact') ?? '';
  const product = params.get('product') ?? '';
  const [query, setQuery] = useState('');
  const [cycle, setCycle] = useState<BillingCycle | ''>('');
  const [pricing, setPricing] = useState<PricingStatus | ''>('');
  const [status, setStatus] = useState<LicenseStatus | ''>('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'product', dir: 1 });

  const [editing, setEditing] = useState<License | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<License | null>(null);
  const [renewing, setRenewing] = useState<License | null>(null);
  const [emailing, setEmailing] = useState<License | null>(null);
  const del = useDeleteLicense();

  const today = startOfToday();
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  /** The products on at least one license, by name: the license filter's choices. */
  const products = useMemo(() => {
    const byId = new Map((licenses ?? []).map((l) => [l.productId, l.product]));
    return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [licenses]);

  const rows = useMemo(() => {
    if (!licenses) return [];
    const q = query.trim().toLowerCase();
    const filtered = licenses.filter((l) => {
      if (tab !== 'all' && l.direction !== tab) return false;
      if (product && l.productId !== product) return false;
      if (cycle && l.billingCycle !== cycle) return false;
      if (pricing && l.pricingStatus !== pricing) return false;
      if (status && l.status !== status) return false;
      if (flag && !attentionFlags(l, today).includes(flag)) return false;
      if (contactFilter && l.contactId !== contactFilter) return false;
      if (q) {
        const c = contactDetails(l);
        const hay = [l.name, l.product, l.company, l.department, c.phone, c.email, c.person, l.notes].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const val = (l: License): string | number => {
      switch (sort.key) {
        case 'name':
          return l.name.toLowerCase();
        case 'product':
          return `${l.product.toLowerCase()}\u0000${l.name.toLowerCase()}`;
        case 'amount':
          return l.amount ?? -1;
        case 'monthly':
          return monthlyValue(l);
        case 'renewal':
          return nextRenewal(l, today)?.days ?? Number.MAX_SAFE_INTEGER;
      }
    };
    return filtered.sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
    });
  }, [licenses, tab, product, cycle, pricing, status, flag, contactFilter, query, sort]);

  if (isPending) return <PageSkeleton />;
  if (error || !licenses) return <LoadError error={error} onRetry={() => void refetch()} />;

  const currency = primaryCurrency(licenses);
  const totals = rows.reduce(
    (t, l) => {
      if (l.currency === currency) t[l.direction] += monthlyValue(l);
      return t;
    },
    { incoming: 0, outgoing: 0 },
  );
  const counts = {
    all: licenses.length,
    incoming: licenses.filter((l) => l.direction === 'incoming').length,
    outgoing: licenses.filter((l) => l.direction === 'outgoing').length,
  };
  const anyFilter = !!(query || product || cycle || pricing || status || flag || contactFilter);
  const contactName = contactFilter ? (licenses.find((l) => l.contactId === contactFilter)?.contact?.name ?? 'Contact') : null;

  const openForm = (l: License | null) => {
    setEditing(l);
    setFormOpen(true);
  };
  const fromForm = (open: (l: License) => void) => (l: License) => {
    setFormOpen(false);
    open(l);
  };
  const doDelete = async () => {
    if (!deleting) return;
    try {
      await del.mutateAsync(deleting.id);
      toast({ tone: 'success', title: 'License deleted', message: `${deleting.product} · ${deleting.name}` });
      setDeleting(null);
    } catch (err) {
      toast({ tone: 'error', title: 'Could not delete', message: err instanceof ApiError ? err.message : undefined });
    }
  };
  const clearFilters = () => {
    setQuery('');
    setCycle('');
    setPricing('');
    setStatus('');
    const next = new URLSearchParams(params);
    next.delete('flag');
    next.delete('contact');
    next.delete('product');
    setParams(next, { replace: true });
  };

  const SortHead = ({ k, children, right }: { k: SortKey; children: string; right?: boolean }) => {
    const active = sort.key === k;
    const Icon = active ? (sort.dir === 1 ? ArrowUp : ArrowDown) : ChevronsUpDown;
    return (
      <th className={cx('px-3 py-3 font-medium', right && 'text-right')} aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
        <button
          onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? ((-s.dir) as 1 | -1) : 1 }))}
          className={cx('inline-flex items-center gap-1 transition-colors hover:text-fg', active && 'text-fg')}
        >
          {children}
          <Icon className="size-3.5" aria-hidden />
        </button>
      </th>
    );
  };

  return (
    <>
      <PageHeader
        title="Licenses"
        subtitle="Everything we pay for and every license we sell"
        actions={
          <>
            <button className="btn btn-ghost" onClick={() => downloadText(`raione-licenses-${toIsoDate(today)}.csv`, licensesToCsv(rows))} disabled={!rows.length}>
              <Download className="size-4" /> Export CSV
            </button>
            {canEdit && (
              <motion.button whileTap={{ scale: 0.97 }} className="btn btn-primary" onClick={() => openForm(null)}>
                <Plus className="size-4" /> Add license
              </motion.button>
            )}
          </>
        }
      />

      {/* Tabs */}
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-white/[0.06]" role="tablist">
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              role="tab"
              aria-selected={active}
              onClick={() => setParam('dir', t.key === 'all' ? null : t.key)}
              className={cx('relative flex items-center gap-2 whitespace-nowrap px-4 py-2.5 text-sm font-medium transition-colors', active ? 'text-fg' : 'text-fg-muted hover:text-fg')}
            >
              {t.key !== 'all' && <DirectionTag direction={t.key} short />}
              {t.label}
              <span className="tabular rounded-full bg-white/[0.06] px-1.5 text-[11px] text-fg-muted">{counts[t.key]}</span>
              {active && <motion.span layoutId="lic-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-gradient-to-r from-brand-blue to-brand-violet" />}
            </button>
          );
        })}
      </div>

      {/* Filters: one row above everything they scope */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <input className="input pl-9" placeholder="Search name, license, contact…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search" />
        </div>
        <select className="input w-auto" value={product} onChange={(e) => setParam('product', e.target.value || null)} aria-label="License">
          <option value="">All licenses</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select className="input w-auto" value={cycle} onChange={(e) => setCycle(e.target.value as BillingCycle | '')} aria-label="Billing cycle">
          <option value="">Any cycle</option>
          {(Object.keys(CYCLE_LABEL) as BillingCycle[]).map((c) => (
            <option key={c} value={c}>
              {CYCLE_LABEL[c]}
            </option>
          ))}
        </select>
        <select className="input w-auto" value={pricing} onChange={(e) => setPricing(e.target.value as PricingStatus | '')} aria-label="Pricing">
          <option value="">Any pricing</option>
          {(Object.keys(PRICING_LABEL) as PricingStatus[]).map((p) => (
            <option key={p} value={p}>
              {PRICING_LABEL[p]}
            </option>
          ))}
        </select>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value as LicenseStatus | '')} aria-label="Status">
          <option value="">Any status</option>
          {(Object.keys(STATUS_LABEL) as LicenseStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <AnimatePresence>
          {contactName && (
            <motion.span
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="inline-flex items-center gap-1.5 rounded-full border border-incoming/40 bg-incoming/10 py-1 pl-2.5 pr-1 text-xs text-fg"
            >
              <BookUser className="size-3.5 text-incoming" aria-hidden />
              {contactName}
              <button onClick={() => setParam('contact', null)} className="rounded-full p-0.5 hover:bg-white/10" aria-label="Remove contact filter">
                <X className="size-3.5" />
              </button>
            </motion.span>
          )}
          {flag && FLAG_INFO[flag] && (
            <motion.span
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="inline-flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning/10 py-1 pl-2.5 pr-1 text-xs text-fg"
            >
              <TriangleAlert className="size-3.5 text-warning" aria-hidden />
              {FLAG_INFO[flag].label}
              <button onClick={() => setParam('flag', null)} className="rounded-full p-0.5 hover:bg-white/10" aria-label="Remove filter">
                <X className="size-3.5" />
              </button>
            </motion.span>
          )}
        </AnimatePresence>
        {anyFilter && (
          <button onClick={clearFilters} className="text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline">
            Clear filters
          </button>
        )}
      </div>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={Inbox} title={anyFilter ? 'No licenses match these filters' : 'No licenses yet'}>
            {anyFilter ? 'Try clearing a filter.' : canEdit ? 'Add your first license to start tracking it.' : null}
          </EmptyState>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/[0.06] text-left text-xs text-fg-subtle">
                    <SortHead k="name">Name</SortHead>
                    <SortHead k="product">License</SortHead>
                    <SortHead k="amount" right>
                      Amount
                    </SortHead>
                    <SortHead k="monthly" right>
                      Per month
                    </SortHead>
                    <SortHead k="renewal">Next renewal</SortHead>
                    <th className="px-3 py-3 font-medium">Pricing</th>
                    {canEdit && <th className="px-3 py-3" aria-label="Actions" />}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((l, i) => {
                    const r = nextRenewal(l, today);
                    const flags = attentionFlags(l, today);
                    return (
                      <motion.tr
                        key={l.id}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(i * 0.02, 0.35), duration: 0.3 }}
                        onClick={() => openForm(l)}
                        className={cx('group cursor-pointer border-b border-white/[0.04] transition-colors last:border-0 hover:bg-white/[0.03]', l.status !== 'active' && 'opacity-60')}
                      >
                        <td className="max-w-64 px-3 py-3">
                          <div className="flex items-center gap-2.5">
                            <DirectionTag direction={l.direction} short />
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 truncate font-medium text-fg">
                                {l.name}
                                {flags.length > 0 && (
                                  <span title={flags.map((f) => FLAG_INFO[f].label).join(' · ')}>
                                    <TriangleAlert className={cx('size-3.5', flags.includes('overdue') ? 'text-critical' : 'text-warning')} aria-label={flags.map((f) => FLAG_INFO[f].label).join(', ')} />
                                  </span>
                                )}
                              </p>
                              <p className="truncate text-xs text-fg-subtle">{subline(l)}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-fg-muted">{l.product}</td>
                        <td className="tabular px-3 py-3 text-right">
                          <span className="font-medium text-fg">{l.amount !== null ? money(l.amount, l.currency) : '—'}</span>
                          <span className="block text-xs text-fg-subtle">{l.billingCycle ? CYCLE_LABEL[l.billingCycle] : 'No cycle'}</span>
                        </td>
                        <td className="tabular px-3 py-3 text-right text-fg-muted">{monthlyValue(l) > 0 ? money(monthlyValue(l), l.currency) : '—'}</td>
                        <td className="px-3 py-3">
                          {r ? (
                            <div className="flex flex-col items-start gap-1">
                              <span className="tabular text-fg">{fmtDate(r.date)}</span>
                              <UrgencyBadge renewal={r} />
                              {l.lastRenewedOn && <span className="text-[11px] text-fg-subtle">Renewed {fmtDate(parseIsoDate(l.lastRenewedOn))}</span>}
                            </div>
                          ) : (
                            <span className="text-fg-subtle">{l.status === 'active' ? 'Not scheduled' : <LifecycleBadge status={l.status} />}</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <PricingBadge status={l.pricingStatus} />
                        </td>
                        {canEdit && (
                          <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                            <div className="flex justify-end gap-1 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                              {canRenew(l) && (
                                <RowAction label="Renew" onClick={() => setRenewing(l)} tone="good">
                                  <CalendarCheck className="size-4" />
                                </RowAction>
                              )}
                              {r && (
                                <RowAction label="E-mail a reminder" onClick={() => setEmailing(l)}>
                                  <Send className="size-4" />
                                </RowAction>
                              )}
                              <RowAction label="Edit" onClick={() => openForm(l)}>
                                <Pencil className="size-4" />
                              </RowAction>
                              <RowAction label="Delete" onClick={() => setDeleting(l)} tone="danger">
                                <Trash2 className="size-4" />
                              </RowAction>
                            </div>
                          </td>
                        )}
                      </motion.tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="divide-y divide-white/[0.05] md:hidden">
              {rows.map((l) => {
                const r = nextRenewal(l, today);
                return (
                  <li key={l.id}>
                    <button onClick={() => openForm(l)} className="flex w-full items-start gap-3 px-4 py-3.5 text-left hover:bg-white/[0.03]">
                      <DirectionTag direction={l.direction} short />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-fg">{l.name}</p>
                        <p className="truncate text-xs text-fg-subtle">{l.product}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {r && <UrgencyBadge renewal={r} />}
                          <PricingBadge status={l.pricingStatus} />
                          <LifecycleBadge status={l.status} />
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="tabular font-medium text-fg">{l.amount !== null ? money(l.amount, l.currency) : '—'}</p>
                        <p className="text-xs text-fg-subtle">{l.billingCycle ? CYCLE_LABEL[l.billingCycle] : ''}</p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-3 text-xs text-fg-muted">
              <span>
                Showing {rows.length} of {licenses.length}
              </span>
              <span className="tabular flex flex-wrap gap-4">
                <span>
                  {DIRECTION_LABEL.incoming}: <span className="font-medium text-fg">{money(totals.incoming, currency)}</span>/mo
                </span>
                <span>
                  {DIRECTION_LABEL.outgoing}: <span className="font-medium text-fg">{money(totals.outgoing, currency)}</span>/mo
                </span>
              </span>
            </div>
          </>
        )}
      </Card>

      <LicenseForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        license={editing}
        readOnly={!canEdit}
        all={licenses}
        defaultDirection={tab === 'incoming' ? 'incoming' : 'outgoing'}
        onRenew={canEdit ? fromForm(setRenewing) : undefined}
        onEmail={canEdit ? fromForm(setEmailing) : undefined}
      />
      <RenewDialog open={!!renewing} license={renewing} onClose={() => setRenewing(null)} />
      <SendReminderDialog open={!!emailing} license={emailing} onClose={() => setEmailing(null)} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => void doDelete()}
        title="Delete license?"
        busy={del.isPending}
      >
        <strong className="text-fg">{deleting?.product}</strong> for <strong className="text-fg">{deleting?.name}</strong> will be removed. A full copy is kept in the activity log.
      </ConfirmDialog>
    </>
  );
}

/** Second line under the name: the client's contact person and phone or e-mail, or the company. */
function subline(l: License): string {
  const c = contactDetails(l);
  const parts = l.direction === 'incoming' ? [c.person, c.phone ?? c.email] : [l.company, c.phone];
  return parts.filter(Boolean).join(' · ') || '—';
}
