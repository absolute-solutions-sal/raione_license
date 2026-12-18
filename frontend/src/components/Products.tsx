import { useEffect, useId, useState, type FormEvent } from 'react';
import { Package } from 'lucide-react';
import { ApiError, fieldErrors } from '../lib/api';
import { useSaveProduct } from '../lib/queries';
import type { Product } from '../lib/types';
import { Modal } from './Modal';
import { SearchPicker } from './SearchPicker';
import { useToast } from './Toast';
import { ErrorNote, Field, Spinner } from './ui';

/* ---------- add / edit form ---------- */

export function ProductFormModal({
  open,
  onClose,
  product,
  initialName = '',
  readOnly,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  product: Product | null;
  initialName?: string;
  readOnly?: boolean;
  onSaved?: (p: Product) => void;
}) {
  const save = useSaveProduct();
  const toast = useToast();
  const uid = useId();
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setName(product?.name ?? initialName);
    setNotes(product?.notes ?? '');
    setLocal({});
    save.reset();
  }, [open, product, initialName]);

  const errs = { ...fieldErrors(save.error), ...local };
  const general = save.error instanceof ApiError && !save.error.fields.length ? save.error.message : null;
  const id = (k: string) => `${uid}-${k}`;
  const renames = product && product.licenseCount > 0 && name.trim() && name.trim() !== product.name;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!name.trim()) {
      setLocal({ name: 'Required' });
      return;
    }
    setLocal({});
    try {
      const res = await save.mutateAsync({ id: product?.id, input: { name: name.trim(), notes: notes.trim() || null } });
      toast({ tone: 'success', title: product ? 'Product updated' : 'Product added', message: res.product.name });
      onSaved?.(res.product);
      onClose();
    } catch {
      /* shown inline */
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={readOnly ? 'Product' : product ? 'Edit product' : 'New product'}
      subtitle={product ? product.name : 'A license or product you sell or pay for'}
      footer={
        readOnly ? (
          <button className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        ) : (
          <>
            <button className="btn btn-ghost" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form={id('form')} disabled={save.isPending}>
              {save.isPending && <Spinner />} {product ? 'Save changes' : 'Add product'}
            </button>
          </>
        )
      }
    >
      <form id={id('form')} onSubmit={submit} noValidate>
        <fieldset disabled={readOnly} className="space-y-4">
          {general && <ErrorNote>{general}</ErrorNote>}
          <Field
            label="License / product name"
            error={errs.name}
            hint={renames ? `Renames it on ${product.licenseCount} license${product.licenseCount === 1 ? '' : 's'}` : undefined}
            htmlFor={id('name')}
          >
            <input id={id('name')} className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} aria-invalid={!!errs.name} data-autofocus />
          </Field>
          <Field label="Description" error={errs.notes} htmlFor={id('notes')}>
            <textarea
              id={id('notes')}
              className="input min-h-20 resize-y"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={2000}
              placeholder="Optional: what it is, plan or tier, vendor…"
            />
          </Field>
        </fieldset>
      </form>
    </Modal>
  );
}

/* ---------- searchable picker ---------- */

const matchesProduct = (p: Product, q: string) => p.name.toLowerCase().includes(q) || !!p.notes?.toLowerCase().includes(q);

/** Chooses a product from the product list, with "add new" at the bottom. */
export function ProductPicker({
  id,
  products,
  value,
  onChange,
  onCreateNew,
  invalid,
  disabled,
}: {
  id: string;
  products: Product[];
  value: string | null;
  onChange: (p: Product) => void;
  onCreateNew?: (name: string) => void;
  invalid?: boolean;
  disabled?: boolean;
}) {
  return (
    <SearchPicker
      id={id}
      items={products}
      value={value}
      onChange={onChange}
      onCreateNew={onCreateNew}
      matches={matchesProduct}
      placeholder="Search your products…"
      emptyText="No products yet: type a name to add one"
      createText={(name) => (
        <>
          Add <strong>“{name}”</strong> as a new product
        </>
      )}
      renderItem={(p) => (
        <>
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-violet/15 text-fg-muted">
            <Package className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-fg">{p.name}</span>
            <span className="block truncate text-xs text-fg-subtle">
              {p.notes || (p.licenseCount ? `On ${p.licenseCount} license${p.licenseCount === 1 ? '' : 's'}` : 'Not used yet')}
            </span>
          </span>
        </>
      )}
      invalid={invalid}
      disabled={disabled}
    />
  );
}
