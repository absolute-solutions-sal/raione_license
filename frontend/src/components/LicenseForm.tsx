import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { ArrowDownLeft, ArrowUpRight, CalendarCheck, History, Send } from 'lucide-react';
import { ApiError, fieldErrors } from '../lib/api';
import { canRenew, nextRenewal } from '../lib/licenses';
import { useContacts, useProducts, useSaveLicense } from '../lib/queries';
import {
  CYCLE_LABEL,
  DIRECTION_LABEL,
  PRICING_LABEL,
  STATUS_LABEL,
  type BillingCycle,
  type Direction,
  type License,
  type LicenseInput,
  type LicenseStatus,
  type PricingStatus,
} from '../lib/types';
import { ContactFormModal, ContactPicker } from './Contacts';
import { ProductFormModal, ProductPicker } from './Products';
import { RenewalHistory } from './LicenseActions';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { ErrorNote, Field, SERIES_COLOR, Spinner, cx } from './ui';

interface FormState {
  name: string;
  product: string;
  productId: string | null;
  direction: Direction;
  amount: string;
  currency: string;
  billingCycle: BillingCycle | '';
  pricingStatus: PricingStatus;
  renewalDate: string;
  renewalDay: string;
  status: LicenseStatus;
  department: string;
  company: string;
  contactNumber: string;
  notes: string;
  contactId: string | null;
}

const empty = (direction: Direction = 'outgoing'): FormState => ({
  name: '',
  product: '',
  productId: null,
  direction,
  amount: '',
  currency: 'USD',
  billingCycle: 'monthly',
  pricingStatus: 'confirmed',
  renewalDate: '',
  renewalDay: '',
  status: 'active',
  department: '',
  company: '',
  contactNumber: '',
  notes: '',
  contactId: null,
});

const fromLicense = (l: License): FormState => ({
  name: l.name,
  product: l.product,
  productId: l.productId,
  direction: l.direction,
  amount: l.amount === null ? '' : String(l.amount),
  currency: l.currency,
  billingCycle: l.billingCycle ?? '',
  pricingStatus: l.pricingStatus,
  renewalDate: l.renewalDate ?? '',
  renewalDay: l.renewalDay === null ? '' : String(l.renewalDay),
  status: l.status,
  department: l.department ?? '',
  company: l.company ?? '',
  contactNumber: l.contactNumber ?? '',
  notes: l.notes ?? '',
  contactId: l.contactId,
});

function toInput(f: FormState): LicenseInput {
  const amount = f.amount.trim() === '' ? null : Number(f.amount);
  const day = f.renewalDay.trim() === '' ? null : Number(f.renewalDay);
  return {
    name: f.name.trim(),
    product: f.product.trim(),
    productId: f.productId,
    direction: f.direction,
    amount: amount !== null && Number.isFinite(amount) ? amount : null,
    currency: f.currency.trim().toUpperCase() || 'USD',
    billingCycle: f.billingCycle || null,
    pricingStatus: f.pricingStatus,
    renewalDate: f.renewalDate || null,
    renewalDay: day !== null && Number.isFinite(day) ? day : null,
    status: f.status,
    department: f.department.trim() || null,
    company: f.company.trim() || null,
    contactNumber: f.contactNumber.trim() || null,
    notes: f.notes.trim() || null,
    contactId: f.direction === 'incoming' ? f.contactId : null,
  };
}

export function LicenseForm({
  open,
  onClose,
  license,
  readOnly,
  all,
  defaultDirection,
  onRenew,
  onEmail,
}: {
  open: boolean;
  onClose: () => void;
  license: License | null;
  readOnly: boolean;
  all: License[];
  defaultDirection?: Direction;
  /** Shown as footer buttons when editing an existing license. */
  onRenew?: (l: License) => void;
  onEmail?: (l: License) => void;
}) {
  const [form, setForm] = useState<FormState>(() => (license ? fromLicense(license) : empty(defaultDirection)));
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const save = useSaveLicense();
  const contacts = useContacts();
  const products = useProducts();
  const toast = useToast();
  const uid = useId();
  const [newContact, setNewContact] = useState<string | null>(null);
  const [newProduct, setNewProduct] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm(license ? fromLicense(license) : empty(defaultDirection));
      setLocalErrors({});
      save.reset();
    }
  }, [open, license]);

  const suggestions = useMemo(() => {
    const uniq = (k: 'company' | 'department') =>
      [...new Set(all.map((l) => l[k]).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));
    return { company: uniq('company'), department: uniq('department') };
  }, [all]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const errors = { ...fieldErrors(save.error), ...localErrors };
  const generalError = save.error instanceof ApiError && !save.error.fields.length ? save.error.message : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const errs: Record<string, string> = {};
    if (form.direction === 'incoming' && !form.contactId) errs.name = 'Choose the client from your contacts';
    else if (!form.name.trim()) errs.name = 'Required';
    if (!form.productId) errs.product = 'Choose a product from the list';
    if (form.amount.trim() && !(Number(form.amount) >= 0)) errs.amount = 'Enter a positive number';
    if (form.renewalDay.trim() && !/^(?:[1-9]|[12]\d|3[01])$/.test(form.renewalDay.trim())) errs.renewalDay = '1–31';
    setLocalErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      await save.mutateAsync({ id: license?.id, input: toInput(form) });
      toast({ tone: 'success', title: license ? 'License updated' : 'License added', message: `${form.product} · ${form.name}` });
      onClose();
    } catch {
      /* shown inline */
    }
  };

  const id = (k: string) => `${uid}-${k}`;
  const cycle = form.billingCycle;
  const incoming = form.direction === 'incoming';
  const dueNow = license ? nextRenewal(license) : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={readOnly ? 'License details' : license ? 'Edit license' : 'Add license'}
      subtitle={license ? `${license.product} · ${license.name}` : 'Something you pay for, or something a client pays you for'}
      footer={
        readOnly ? (
          <button className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        ) : (
          <>
            {license && (onRenew || onEmail) && (
              <div className="mr-auto flex gap-2">
                {onRenew && canRenew(license) && (
                  <button className="btn btn-ghost" type="button" onClick={() => onRenew(license)}>
                    <CalendarCheck className="size-4 text-good" /> Renew
                  </button>
                )}
                {onEmail && dueNow && (
                  <button className="btn btn-ghost" type="button" onClick={() => onEmail(license)} title="E-mail a reminder about this license">
                    <Send className="size-4 text-brand-blue" /> <span className="hidden sm:inline">E-mail</span>
                  </button>
                )}
              </div>
            )}
            <button className="btn btn-ghost" onClick={onClose} type="button">
              Cancel
            </button>
            <button className="btn btn-primary" form={id('form')} type="submit" disabled={save.isPending}>
              {save.isPending && <Spinner />} {license ? 'Save changes' : 'Add license'}
            </button>
          </>
        )
      }
    >
      <form id={id('form')} onSubmit={submit} noValidate>
        <fieldset disabled={readOnly} className="space-y-5">
          {generalError && <ErrorNote>{generalError}</ErrorNote>}

          <div>
            <span className="label">Payment direction</span>
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] p-1" role="radiogroup">
              {(['incoming', 'outgoing'] as Direction[]).map((d) => {
                const active = form.direction === d;
                const Icon = d === 'incoming' ? ArrowDownLeft : ArrowUpRight;
                return (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setForm((f) => ({ ...f, direction: d, contactId: d === 'incoming' ? f.contactId : null, name: d === f.direction ? f.name : '' }))}
                    className={cx('relative flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors', active ? 'text-fg' : 'text-fg-muted hover:text-fg')}
                  >
                    {active && (
                      <motion.span
                        layoutId={`${uid}-dir`}
                        className="absolute inset-0 rounded-lg border border-white/10 bg-white/[0.07]"
                        transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                      />
                    )}
                    <Icon className="relative size-4" style={{ color: SERIES_COLOR[d] }} aria-hidden />
                    <span className="relative">{DIRECTION_LABEL[d]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {incoming ? (
              <Field label="Client" error={errors.name ?? errors.contactId} htmlFor={id('name')}>
                <ContactPicker
                  id={id('name')}
                  contacts={contacts.data ?? []}
                  value={form.contactId}
                  onChange={(c) => setForm((f) => ({ ...f, contactId: c.id, name: c.name }))}
                  onCreateNew={readOnly ? undefined : (name) => setNewContact(name)}
                  invalid={!!errors.name}
                  disabled={readOnly}
                />
              </Field>
            ) : (
              <Field label="Name / account / domain" error={errors.name} htmlFor={id('name')}>
                <input id={id('name')} className="input" value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={200} aria-invalid={!!errors.name} data-autofocus />
              </Field>
            )}
            <Field label="License / product" error={errors.product ?? errors.productId} htmlFor={id('product')}>
              <ProductPicker
                id={id('product')}
                products={products.data ?? []}
                value={form.productId}
                onChange={(p) => setForm((f) => ({ ...f, productId: p.id, product: p.name }))}
                onCreateNew={readOnly ? undefined : (name) => setNewProduct(name)}
                invalid={!!(errors.product ?? errors.productId)}
                disabled={readOnly}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_7rem_1fr_1fr]">
            <Field label="Amount" error={errors.amount} htmlFor={id('amount')}>
              <input id={id('amount')} className="input tabular" inputMode="decimal" type="number" min="0" step="0.01" placeholder="Not set" value={form.amount} onChange={(e) => set('amount', e.target.value)} aria-invalid={!!errors.amount} />
            </Field>
            <Field label="Currency" error={errors.currency} htmlFor={id('currency')}>
              <input id={id('currency')} className="input uppercase" maxLength={3} value={form.currency} onChange={(e) => set('currency', e.target.value.replace(/[^a-z]/gi, ''))} />
            </Field>
            <Field label="Billing cycle" error={errors.billingCycle} htmlFor={id('cycle')}>
              <select id={id('cycle')} className="input" value={form.billingCycle} onChange={(e) => set('billingCycle', e.target.value as BillingCycle | '')}>
                <option value="">Not set</option>
                {(Object.keys(CYCLE_LABEL) as BillingCycle[]).map((c) => (
                  <option key={c} value={c}>
                    {CYCLE_LABEL[c]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Pricing" error={errors.pricingStatus} htmlFor={id('pricing')}>
              <select id={id('pricing')} className="input" value={form.pricingStatus} onChange={(e) => set('pricingStatus', e.target.value as PricingStatus)}>
                {(Object.keys(PRICING_LABEL) as PricingStatus[]).map((p) => (
                  <option key={p} value={p}>
                    {PRICING_LABEL[p]}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {(cycle === 'monthly' || cycle === '') && (
              <Field label="Renewal day of month" error={errors.renewalDay} hint="Renews on this day every month" htmlFor={id('day')}>
                <input id={id('day')} className="input tabular" type="number" min="1" max="31" inputMode="numeric" placeholder="e.g. 5" value={form.renewalDay} onChange={(e) => set('renewalDay', e.target.value)} aria-invalid={!!errors.renewalDay} />
              </Field>
            )}
            <Field
              label={cycle === 'one_time' ? 'Due date' : 'Next renewal date'}
              error={errors.renewalDate}
              hint={cycle && cycle !== 'one_time' ? 'Use “Renew” to record a renewal and move it forward' : undefined}
              htmlFor={id('date')}
            >
              <input id={id('date')} className="input tabular" type="date" min="2000-01-01" max="2100-12-31" value={form.renewalDate} onChange={(e) => set('renewalDate', e.target.value)} aria-invalid={!!errors.renewalDate} />
            </Field>
            <Field label="Status" error={errors.status} htmlFor={id('status')}>
              <select id={id('status')} className="input" value={form.status} onChange={(e) => set('status', e.target.value as LicenseStatus)}>
                {(Object.keys(STATUS_LABEL) as LicenseStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Company" error={errors.company} htmlFor={id('company')}>
              <input id={id('company')} className="input" list={id('companies')} value={form.company} onChange={(e) => set('company', e.target.value)} maxLength={120} />
              <datalist id={id('companies')}>
                {suggestions.company.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </Field>
            <Field label="Department" error={errors.department} htmlFor={id('dept')}>
              <input id={id('dept')} className="input" list={id('depts')} value={form.department} onChange={(e) => set('department', e.target.value)} maxLength={120} />
              <datalist id={id('depts')}>
                {suggestions.department.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </Field>
            {!incoming || form.contactNumber ? (
              <Field label="Contact number" error={errors.contactNumber} hint={incoming ? 'Kept from before; the client’s contact is used first' : undefined} htmlFor={id('phone')}>
                <input id={id('phone')} className="input tabular" type="tel" inputMode="tel" value={form.contactNumber} onChange={(e) => set('contactNumber', e.target.value)} maxLength={40} aria-invalid={!!errors.contactNumber} />
              </Field>
            ) : null}
          </div>

          <Field label="Notes" error={errors.notes} htmlFor={id('notes')}>
            <textarea id={id('notes')} className="input min-h-20 resize-y" value={form.notes} onChange={(e) => set('notes', e.target.value)} maxLength={2000} rows={3} />
          </Field>

          {license && (
            <div className="border-t border-white/[0.06] pt-5">
              <p className="label flex items-center gap-1.5">
                <History className="size-3.5" aria-hidden /> Renewal history
                {license.lastRenewedOn && <span className="font-normal text-fg-subtle">· last renewed {fmtIso(license.lastRenewedOn)}</span>}
              </p>
              <RenewalHistory licenseId={license.id} limit={10} />
            </div>
          )}
        </fieldset>
      </form>

      <ContactFormModal
        open={newContact !== null}
        onClose={() => setNewContact(null)}
        contact={null}
        initialName={newContact ?? ''}
        onSaved={(c) => setForm((f) => ({ ...f, contactId: c.id, name: c.name }))}
      />
      <ProductFormModal
        open={newProduct !== null}
        onClose={() => setNewProduct(null)}
        product={null}
        initialName={newProduct ?? ''}
        onSaved={(p) => setForm((f) => ({ ...f, productId: p.id, product: p.name }))}
      />
    </Modal>
  );
}

const fmtIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
