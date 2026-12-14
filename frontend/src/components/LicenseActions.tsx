import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { CalendarCheck, History, Send } from 'lucide-react';
import { ApiError, fieldErrors } from '../lib/api';
import { fmtDate, money } from '../lib/format';
import { contactDetails, nextCycleDate, nextRenewal, parseIsoDate, startOfToday, toIsoDate } from '../lib/licenses';
import { useLicenseRenewals, useReminderSettings, useRenewLicense, useSendReminder } from '../lib/queries';
import { CYCLE_LABEL, type License, type RenewalRecord } from '../lib/types';
import { EmailListInput } from './EmailListInput';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { DirectionTag, ErrorNote, Field, Spinner, UrgencyBadge, cx } from './ui';

const iso = (s: string | null) => (s ? fmtDate(parseIsoDate(s)) : '—');

/* ---------- renewal history ---------- */

export function RenewalHistory({ licenseId, limit, compact }: { licenseId: string; limit?: number; compact?: boolean }) {
  const { data, isPending } = useLicenseRenewals(licenseId);
  if (isPending) return <div className="skeleton h-14" />;
  const list = (data ?? []).slice(0, limit);
  if (!list.length) return <p className="text-sm text-fg-subtle">No renewals recorded yet.</p>;
  return (
    <ol className="relative space-y-3 border-l border-white/[0.08] pl-5">
      {list.map((r: RenewalRecord, i) => (
        <motion.li key={r.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="relative">
          <span className="absolute -left-[25px] top-1.5 grid size-2.5 place-items-center rounded-full bg-good ring-4 ring-ink-850" aria-hidden />
          <p className="text-sm text-fg">
            Renewed on <span className="font-medium">{iso(r.renewedOn)}</span>
            {r.amount !== null && <span className="tabular text-fg-muted"> · {money(r.amount, r.currency)}</span>}
          </p>
          <p className="text-xs text-fg-subtle">
            {r.dueDate ? `Was due ${iso(r.dueDate)}` : 'No due date'} → {r.nextDueDate ? `next due ${iso(r.nextDueDate)}` : 'no further renewal'}
            {!compact && r.createdByName && ` · by ${r.createdByName}`}
          </p>
          {r.note && <p className="mt-0.5 text-xs italic text-fg-muted">“{r.note}”</p>}
        </motion.li>
      ))}
    </ol>
  );
}

/* ---------- renew ---------- */

export function RenewDialog({ license, open, onClose }: { license: License | null; open: boolean; onClose: () => void }) {
  const renew = useRenewLicense();
  const toast = useToast();
  const uid = useId();
  const [renewedOn, setRenewedOn] = useState('');
  const [amount, setAmount] = useState('');
  const [next, setNext] = useState('');
  const [note, setNote] = useState('');

  const today = startOfToday();
  const due = license ? nextRenewal({ ...license, status: 'active' }, today) : null;

  useEffect(() => {
    if (!open || !license) return;
    setRenewedOn(toIsoDate(today));
    setAmount(license.amount === null ? '' : String(license.amount));
    const n = due ? nextCycleDate(license, due.date) : null;
    setNext(n ? toIsoDate(n) : '');
    setNote('');
    renew.reset();
  }, [open, license]);

  if (!license) return null;
  const errs = fieldErrors(renew.error);
  const general = renew.error instanceof ApiError && !renew.error.fields.length ? renew.error.message : null;
  const id = (k: string) => `${uid}-${k}`;
  const verb = license.direction === 'incoming' ? 'Payment received on' : 'Renewed on';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const amt = amount.trim() === '' ? null : Number(amount);
    try {
      const res = await renew.mutateAsync({
        id: license.id,
        body: {
          renewedOn,
          nextRenewalDate: next || null,
          amount: amt !== null && Number.isFinite(amt) ? amt : null,
          note: note.trim() || null,
        },
      });
      toast({
        tone: 'success',
        title: 'Renewal recorded',
        message: `${license.product} · ${license.name}${res.license.renewalDate ? ` · next due ${iso(res.license.renewalDate)}` : ''}`,
      });
      onClose();
    } catch {
      /* inline */
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <CalendarCheck className="size-5 text-good" aria-hidden /> Record renewal
        </span>
      }
      subtitle={`${license.product} · ${license.name}`}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form={id('form')} disabled={renew.isPending}>
            {renew.isPending && <Spinner />} Mark as renewed
          </button>
        </>
      }
    >
      <form id={id('form')} onSubmit={submit} className="space-y-5" noValidate>
        {general && <ErrorNote>{general}</ErrorNote>}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-4 py-3 text-sm">
          <DirectionTag direction={license.direction} />
          <span className="text-fg-subtle" aria-hidden>·</span>
          <span className="text-fg-muted">
            {license.amount !== null ? money(license.amount, license.currency) : 'No amount'} {license.billingCycle ? CYCLE_LABEL[license.billingCycle].toLowerCase() : ''}
          </span>
          <span className="ml-auto flex items-center gap-2">
            {due ? (
              <>
                <span className="text-fg-muted">Due {fmtDate(due.date)}</span>
                <UrgencyBadge renewal={due} />
              </>
            ) : (
              <span className="text-fg-subtle">No due date</span>
            )}
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={verb} error={errs.renewedOn} htmlFor={id('on')}>
            <input id={id('on')} className="input tabular" type="date" max={toIsoDate(new Date(today.getTime() + 86_400_000))} value={renewedOn} onChange={(e) => setRenewedOn(e.target.value)} required data-autofocus />
          </Field>
          <Field label={`Amount ${license.direction === 'incoming' ? 'received' : 'paid'} (${license.currency})`} error={errs.amount} htmlFor={id('amt')}>
            <input id={id('amt')} className="input tabular" type="number" min="0" step="0.01" inputMode="decimal" placeholder="Not recorded" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field
            label="Next renewal date"
            error={errs.nextRenewalDate}
            hint={license.billingCycle && license.billingCycle !== 'one_time' ? `One ${license.billingCycle === 'annual' ? 'year' : license.billingCycle === 'quarterly' ? 'quarter' : 'month'} after the current due date. Change it if needed.` : 'Leave empty if it does not renew again.'}
            htmlFor={id('next')}
          >
            <input id={id('next')} className="input tabular" type="date" min="2000-01-01" max="2100-12-31" value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
          <Field label="Note" error={errs.note} hint="Optional, e.g. invoice number" htmlFor={id('note')}>
            <input id={id('note')} className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </Field>
        </div>

        <div>
          <p className="label flex items-center gap-1.5">
            <History className="size-3.5" aria-hidden /> Previous renewals
          </p>
          <RenewalHistory licenseId={license.id} limit={4} compact />
        </div>
      </form>
    </Modal>
  );
}

/* ---------- e-mail reminder ---------- */

export function SendReminderDialog({ license, open, onClose }: { license: License | null; open: boolean; onClose: () => void }) {
  const settings = useReminderSettings(open);
  const send = useSendReminder();
  const toast = useToast();
  const uid = useId();
  const [to, setTo] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSeeded(false);
    setMessage('');
    send.reset();
  }, [open, license]);

  useEffect(() => {
    if (!open || seeded || !settings.data) return;
    setTo(settings.data.settings.to);
    setCc(settings.data.settings.cc);
    setSeeded(true);
  }, [open, seeded, settings.data]);

  if (!license) return null;
  const due = nextRenewal({ ...license, status: 'active' }, startOfToday());
  const c = contactDetails(license);
  const configured = settings.data?.mail.configured ?? true;
  const errs = fieldErrors(send.error);
  const general = send.error instanceof ApiError && !send.error.fields.length ? send.error.message : null;
  const id = (k: string) => `${uid}-${k}`;
  const suggestions = [
    ...(c.email ? [{ email: c.email, label: `Client: ${c.email}` }] : []),
    ...(settings.data?.settings.to ?? []).map((e) => ({ email: e, label: e })),
  ];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await send.mutateAsync({ id: license.id, to, cc, message: message.trim() || null });
      toast({ tone: 'success', title: 'Reminder sent', message: `To ${[...to, ...cc].length} recipient${to.length + cc.length === 1 ? '' : 's'}` });
      onClose();
    } catch {
      /* inline */
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <Send className="size-5 text-brand-blue" aria-hidden /> E-mail a reminder
        </span>
      }
      subtitle={`${license.product} · ${license.name}`}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form={id('form')} disabled={send.isPending || !to.length || !configured || !due}>
            {send.isPending ? <Spinner /> : <Send className="size-4" />} Send e-mail
          </button>
        </>
      }
    >
      <form id={id('form')} onSubmit={submit} className="space-y-4" noValidate>
        {!configured && (
          <ErrorNote>E-mail is not set up on the server yet, so nothing can be sent.</ErrorNote>
        )}
        {!due && <ErrorNote>This license has no renewal date, so there is nothing to remind about.</ErrorNote>}
        {general && <ErrorNote>{general}</ErrorNote>}

        <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-4 py-3 text-sm text-fg-muted">
          A formal reminder that <span className="text-fg">{license.product}</span> for <span className="text-fg">{license.name}</span>{' '}
          {due ? (due.overdue ? <>was due on <span className="text-fg">{fmtDate(due.date)}</span></> : <>is due on <span className="text-fg">{fmtDate(due.date)}</span></>) : 'has no due date'}, with the amount, contact details and a link to the dashboard.
          {settings.data?.mail.from && <span className="mt-1 block text-xs text-fg-subtle">From {settings.data.mail.from}</span>}
        </div>

        <Field label="To" error={errs.to} htmlFor={id('to')}>
          <EmailListInput id={id('to')} value={to} onChange={setTo} invalid={!!errs.to} suggestions={suggestions} />
        </Field>
        <Field label="CC" error={errs.cc} hint="The usual To and CC come from Settings. Changes here only apply to this e-mail." htmlFor={id('cc')}>
          <EmailListInput id={id('cc')} value={cc} onChange={setCc} invalid={!!errs.cc} placeholder="Optional" />
        </Field>
        <Field label="Message" error={errs.message} hint="Optional. Added to the e-mail as a note from you." htmlFor={id('msg')}>
          <textarea id={id('msg')} className="input min-h-20 resize-y" rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

/** Small icon button used in tables. */
export function RowAction({ label, onClick, children, tone, busy }: { label: string; onClick: () => void; children: ReactNode; tone?: 'danger' | 'good'; busy?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      disabled={busy}
      className={cx(
        'rounded-lg p-2 text-fg-muted transition-colors hover:bg-white/[0.07]',
        tone === 'danger' ? 'hover:text-critical' : tone === 'good' ? 'hover:text-good' : 'hover:text-fg',
      )}
    >
      {busy ? <Spinner /> : children}
    </button>
  );
}

