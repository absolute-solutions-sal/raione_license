import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { ApiError, fieldErrors } from '../lib/api';
import { useSaveLicense } from '../lib/queries';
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
import { Modal } from './Modal';
import { useToast } from './Toast';
import { ErrorNote, Field, SERIES_COLOR, Spinner, cx } from './ui';

interface FormState {
  name: string;
  product: string;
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
}

const empty = (direction: Direction = 'outgoing'): FormState => ({
  name: '',
  product: '',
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
});

const fromLicense = (l: License): FormState => ({
  name: l.name,
  product: l.product,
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
});

function toInput(f: FormState): LicenseInput {
  const amount = f.amount.trim() === '' ? null : Number(f.amount);
  const day = f.renewalDay.trim() === '' ? null : Number(f.renewalDay);
  return {
    name: f.name.trim(),
    product: f.product.trim(),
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
  };
}

export function LicenseForm({
  open,
  onClose,
  license,
  readOnly,
  all,
  defaultDirection,
}: {
  open: boolean;
  onClose: () => void;
  license: License | null;
  readOnly: boolean;
  all: License[];
  defaultDirection?: Direction;
}) {
  const [form, setForm] = useState<FormState>(() => (license ? fromLicense(license) : empty(defaultDirection)));
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const save = useSaveLicense();
  const toast = useToast();
  const uid = useId();

  useEffect(() => {
    if (open) {
      setForm(license ? fromLicense(license) : empty(defaultDirection));
      setLocalErrors({});
      save.reset();
    }
  }, [open, license]);

  const suggestions = useMemo(() => {
    const uniq = (k: 'product' | 'company' | 'department') =>
      [...new Set(all.map((l) => l[k]).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));
    return { product: uniq('product'), company: uniq('company'), department: uniq('department') };
  }, [all]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const errors = { ...fieldErrors(save.error), ...localErrors };
  const generalError = save.error instanceof ApiError && !save.error.fields.length ? save.error.message : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Required';
    if (!form.product.trim()) errs.product = 'Required';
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
                    onClick={() => set('direction', d)}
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
            <Field label={form.direction === 'incoming' ? 'Client' : 'Name / account / domain'} error={errors.name} htmlFor={id('name')}>
              <input id={id('name')} className="input" value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={200} aria-invalid={!!errors.name} data-autofocus />
            </Field>
            <Field label="License / product" error={errors.product} htmlFor={id('product')}>
              <input id={id('product')} className="input" list={id('products')} value={form.product} onChange={(e) => set('product', e.target.value)} maxLength={200} aria-invalid={!!errors.product} />
              <datalist id={id('products')}>
                {suggestions.product.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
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
              hint={cycle === 'annual' || cycle === 'quarterly' ? 'Use “Mark renewed” to move it forward' : undefined}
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
            <Field label="Contact number" error={errors.contactNumber} htmlFor={id('phone')}>
              <input id={id('phone')} className="input tabular" type="tel" inputMode="tel" value={form.contactNumber} onChange={(e) => set('contactNumber', e.target.value)} maxLength={40} aria-invalid={!!errors.contactNumber} />
            </Field>
          </div>

          <Field label="Notes" error={errors.notes} htmlFor={id('notes')}>
            <textarea id={id('notes')} className="input min-h-20 resize-y" value={form.notes} onChange={(e) => set('notes', e.target.value)} maxLength={2000} rows={3} />
          </Field>
        </fieldset>
      </form>
    </Modal>
  );
}
