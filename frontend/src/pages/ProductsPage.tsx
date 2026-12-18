import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { KeyRound, Package, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { ApiError } from '../lib/api';
import { money } from '../lib/format';
import { monthlyValue, primaryCurrency } from '../lib/licenses';
import { useDeleteProduct, useLicenses, useProducts } from '../lib/queries';
import type { Direction, Product } from '../lib/types';
import { ProductFormModal } from '../components/Products';
import { ConfirmDialog } from '../components/Modal';
import { RowAction } from '../components/LicenseActions';
import { useToast } from '../components/Toast';
import { Card, DirectionTag, EmptyState, PageHeader, cx } from '../components/ui';
import { LoadError, PageSkeleton } from './shared';

type Stats = Record<Direction, { count: number; monthly: number }>;

export function ProductsPage() {
  const products = useProducts();
  const licenses = useLicenses();
  const { can } = useAuth();
  const canEdit = can('admin', 'editor');
  const del = useDeleteProduct();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Product | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<Product | null>(null);

  const currency = primaryCurrency(licenses.data ?? []);

  /** Licenses and money per month for each product, split by payment direction. */
  const stats = useMemo(() => {
    const map = new Map<string, Stats>();
    for (const l of licenses.data ?? []) {
      const s = map.get(l.productId) ?? { incoming: { count: 0, monthly: 0 }, outgoing: { count: 0, monthly: 0 } };
      s[l.direction].count++;
      if (l.currency === currency) s[l.direction].monthly += monthlyValue(l);
      map.set(l.productId, s);
    }
    return map;
  }, [licenses.data, currency]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.data ?? [];
    if (!q) return list;
    return list.filter((p) => [p.name, p.notes].filter(Boolean).join(' ').toLowerCase().includes(q));
  }, [products.data, query]);

  if (products.isPending) return <PageSkeleton />;
  if (products.error || !products.data) return <LoadError error={products.error} onRetry={() => void products.refetch()} />;

  const openForm = (p: Product | null) => {
    setEditing(p);
    setFormOpen(true);
  };

  const doDelete = async () => {
    if (!deleting) return;
    try {
      await del.mutateAsync(deleting.id);
      toast({ tone: 'success', title: 'Product deleted', message: deleting.name });
      setDeleting(null);
    } catch (err) {
      toast({ tone: 'error', title: 'Could not delete', message: err instanceof ApiError ? err.message : undefined });
    }
  };

  return (
    <>
      <PageHeader
        title="Products"
        subtitle="The licenses and products you sell or pay for. Choose one when you add a license."
        actions={
          canEdit && (
            <button className="btn btn-primary" onClick={() => openForm(null)}>
              <Plus className="size-4" /> Add product
            </button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <input className="input pl-9" placeholder="Search name or description…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search products" />
        </div>
        <p className="text-xs text-fg-subtle" aria-live="polite">
          {shown.length} of {products.data.length} product{products.data.length === 1 ? '' : 's'}
        </p>
      </div>

      {shown.length === 0 ? (
        <Card>
          <EmptyState icon={Package} title={products.data.length ? 'No products match' : 'No products yet'}>
            {products.data.length ? 'Try a different search.' : canEdit ? 'Add the licenses and products you sell or pay for.' : 'Nobody has added a product yet.'}
          </EmptyState>
        </Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence initial={false}>
            {shown.map((p, i) => {
              const s = stats.get(p.id);
              return (
                <motion.li
                  key={p.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i * 0.03, 0.3) } }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  className="glass group flex flex-col rounded-2xl p-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-violet/25 to-brand-blue/20 text-fg" aria-hidden>
                      <Package className="size-[18px]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-fg" title={p.name}>
                        {p.name}
                      </p>
                      <p className={cx('mt-0.5 line-clamp-2 text-xs', p.notes ? 'text-fg-muted' : 'text-fg-subtle')}>{p.notes || 'No description'}</p>
                    </div>
                    {canEdit && (
                      <div className="-mr-1 -mt-1 flex shrink-0 opacity-100 transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
                        <RowAction label={`Edit ${p.name}`} onClick={() => openForm(p)}>
                          <Pencil className="size-4" />
                        </RowAction>
                        {p.licenseCount === 0 && (
                          <RowAction label={`Delete ${p.name}`} onClick={() => setDeleting(p)} tone="danger">
                            <Trash2 className="size-4" />
                          </RowAction>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="min-h-3 flex-1" aria-hidden />
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/[0.06] pt-3 text-xs">
                    <Link
                      to={`/licenses?product=${encodeURIComponent(p.id)}`}
                      className={cx('inline-flex items-center gap-1.5 font-medium', p.licenseCount ? 'text-fg hover:text-brand-blue' : 'pointer-events-none text-fg-subtle')}
                      aria-disabled={!p.licenseCount}
                      tabIndex={p.licenseCount ? undefined : -1}
                    >
                      <KeyRound className="size-3.5" aria-hidden />
                      {p.licenseCount} license{p.licenseCount === 1 ? '' : 's'}
                    </Link>
                    {(['incoming', 'outgoing'] as Direction[]).map((d) =>
                      s?.[d].count ? (
                        <span key={d} className="inline-flex items-center gap-1.5 text-fg-muted" title={d === 'incoming' ? 'Sold to clients' : 'Paid for by us'}>
                          <DirectionTag direction={d} short />
                          <span className="tabular">
                            {s[d].count}
                            {s[d].monthly > 0 && ` · ${money(s[d].monthly, currency)}/mo`}
                          </span>
                        </span>
                      ) : null,
                    )}
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <ProductFormModal open={formOpen} onClose={() => setFormOpen(false)} product={editing} readOnly={!canEdit} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => void doDelete()} title="Delete product?" busy={del.isPending}>
        <strong className="text-fg">{deleting?.name}</strong> will be removed from your products. A copy is kept in the activity log.
      </ConfirmDialog>
    </>
  );
}
