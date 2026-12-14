import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { BellRing, CircleCheck, CircleX, Clock, Mail, MailWarning, Send, Settings2 } from 'lucide-react';
import { ApiError, fieldErrors } from '../lib/api';
import { fmtDate, fmtDateTime } from '../lib/format';
import { parseIsoDate } from '../lib/licenses';
import { useEmailLog, useReminderSettings, useRunReminders, useSaveReminderSettings, useSendTestEmail } from '../lib/queries';
import { DIRECTION_LABEL, type Direction, type ReminderSettings } from '../lib/types';
import { EmailListInput } from '../components/EmailListInput';
import { useToast } from '../components/Toast';
import { Card, CardHeader, EmptyState, ErrorNote, Field, PageHeader, Spinner, cx } from '../components/ui';
import { LoadError, PageSkeleton } from './shared';

const DAY_CHOICES = [60, 30, 14, 7, 3, 1];
const OVERDUE_CHOICES = [
  { value: 0, label: 'Only once' },
  { value: 1, label: 'Every day' },
  { value: 3, label: 'Every 3 days' },
  { value: 7, label: 'Every week' },
  { value: 14, label: 'Every 2 weeks' },
  { value: 30, label: 'Every month' },
];
const KIND_LABEL = { digest: 'Daily summary', license: 'Single reminder', test: 'Test' } as const;

const hourLabel = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function timezones(current: string): string[] {
  let list: string[] = [];
  try {
    list = Intl.supportedValuesOf('timeZone');
  } catch {
    list = ['Asia/Beirut', 'UTC', 'Europe/London', 'Europe/Paris', 'Asia/Dubai', 'America/New_York'];
  }
  return list.includes(current) ? list : [current, ...list];
}

function same(a: ReminderSettings, b: ReminderSettings) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function SettingsPage() {
  const q = useReminderSettings();
  const save = useSaveReminderSettings();
  const test = useSendTestEmail();
  const run = useRunReminders();
  const toast = useToast();
  const uid = useId();
  const [form, setForm] = useState<ReminderSettings | null>(null);

  useEffect(() => {
    if (q.data && !form) setForm(q.data.settings);
  }, [q.data, form]);

  const zones = useMemo(() => timezones(form?.timezone ?? 'Asia/Beirut'), [form?.timezone]);

  if (q.isPending || (q.data && !form)) return <PageSkeleton />;
  if (q.error || !q.data || !form) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;

  const saved = q.data.settings;
  const dirty = !same(form, saved);
  const mail = q.data.mail;
  const errs = fieldErrors(save.error);
  const general = save.error instanceof ApiError && !save.error.fields.length ? save.error.message : null;
  const set = <K extends keyof ReminderSettings>(k: K, v: ReminderSettings[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const id = (k: string) => `${uid}-${k}`;

  const toggleDay = (d: number) => set('daysBefore', form.daysBefore.includes(d) ? form.daysBefore.filter((x) => x !== d) : [...form.daysBefore, d].sort((a, b) => b - a));
  const toggleDir = (d: Direction) => {
    const next = form.directions.includes(d) ? form.directions.filter((x) => x !== d) : [...form.directions, d];
    if (next.length) set('directions', next);
  };

  const doSave = async () => {
    try {
      const res = await save.mutateAsync(form);
      setForm(res.settings);
      toast({ tone: 'success', title: 'Settings saved', message: res.settings.enabled ? `Reminders go out daily from ${hourLabel(res.settings.sendHour)}` : 'Automatic reminders are off' });
    } catch {
      /* shown inline */
    }
  };

  const doTest = async () => {
    try {
      await test.mutateAsync();
      toast({ tone: 'success', title: 'Test e-mail sent', message: `To ${saved.to.join(', ')}` });
    } catch (err) {
      toast({ tone: 'error', title: 'Test e-mail failed', message: err instanceof ApiError ? err.message : undefined });
    }
  };

  const doRun = async () => {
    try {
      const r = await run.mutateAsync();
      const messages: Record<string, string> = {
        sent: `Sent a summary of ${r.count} renewal${r.count === 1 ? '' : 's'}`,
        nothing: 'Nothing new to report: every reminder due today was already sent',
        busy: 'A summary is being sent right now. Try again in a minute.',
        not_configured: 'E-mail is not set up on the server',
        no_recipients: 'Add a recipient first',
        disabled: 'Automatic reminders are off',
      };
      toast({ tone: r.status === 'sent' ? 'success' : 'info', title: r.status === 'sent' ? 'Summary sent' : 'No e-mail sent', message: messages[r.status] ?? r.status });
    } catch (err) {
      toast({ tone: 'error', title: 'Summary failed', message: err instanceof ApiError ? err.message : undefined });
    }
  };

  const needsRecipient = form.enabled && form.to.length === 0;

  return (
    <>
      <PageHeader title="Settings" subtitle="Who gets renewal reminder e-mails, and when" />

      {!mail.configured && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning/[0.07] px-4 py-3 text-sm">
          <MailWarning className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <p className="text-fg-muted">
            <span className="font-medium text-fg">E-mail is not set up on the server yet.</span> You can save these settings now. Nothing is sent until the mail account is added to the server's configuration.
          </p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
        <Card>
          <CardHeader title="Reminder e-mails" subtitle={mail.from ? <>Sent from {mail.from}</> : 'Daily summary of upcoming and overdue renewals'} />
          <div className="space-y-6 p-5 pt-4">
            {general && <ErrorNote>{general}</ErrorNote>}

            <Toggle
              checked={form.enabled}
              onChange={(v) => set('enabled', v)}
              label="Send automatic reminders"
              description="One summary e-mail a day, only on days when something reaches a reminder point."
            />

            <div className={cx('space-y-5 transition-opacity', !form.enabled && 'opacity-60')}>
              <Field label="Send to" htmlFor={id('to')} error={errs.to ?? (needsRecipient ? 'Add at least one address' : undefined)} hint="Press Enter or comma after each address">
                <EmailListInput id={id('to')} value={form.to} onChange={(v) => set('to', v)} invalid={!!errs.to || needsRecipient} />
              </Field>
              <Field label="CC" htmlFor={id('cc')} error={errs.cc} hint="Optional. Anyone who should get a copy.">
                <EmailListInput id={id('cc')} value={form.cc} onChange={(v) => set('cc', v)} invalid={!!errs.cc} placeholder="Add people to copy" />
              </Field>

              <fieldset>
                <legend className="mb-2 text-sm font-medium text-fg">Remind before the renewal date</legend>
                <div className="flex flex-wrap gap-2">
                  {DAY_CHOICES.map((d) => (
                    <Chip key={d} on={form.daysBefore.includes(d)} onClick={() => toggleDay(d)}>
                      {d === 1 ? '1 day' : `${d} days`}
                    </Chip>
                  ))}
                  {form.daysBefore
                    .filter((d) => !DAY_CHOICES.includes(d))
                    .map((d) => (
                      <Chip key={d} on onClick={() => toggleDay(d)}>
                        {d} days
                      </Chip>
                    ))}
                </div>
                <p className="mt-1.5 text-xs text-fg-subtle">Monthly licenses only use reminders shorter than a month.</p>
                {errs.daysBefore && <p className="mt-1 text-xs text-critical">{errs.daysBefore}</p>}
              </fieldset>

              <Toggle checked={form.onDueDay} onChange={(v) => set('onDueDay', v)} label="Remind on the renewal day" small />

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="When overdue" htmlFor={id('overdue')}>
                  <select id={id('overdue')} className="input" value={form.overdueEveryDays} onChange={(e) => set('overdueEveryDays', Number(e.target.value))}>
                    {OVERDUE_CHOICES.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Send at" htmlFor={id('hour')}>
                  <select id={id('hour')} className="input" value={form.sendHour} onChange={(e) => set('sendHour', Number(e.target.value))}>
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {hourLabel(h)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Time zone" htmlFor={id('tz')} error={errs.timezone} className="sm:col-span-2">
                  <select id={id('tz')} className="input" value={form.timezone} onChange={(e) => set('timezone', e.target.value)}>
                    {zones.map((z) => (
                      <option key={z} value={z}>
                        {z.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <fieldset>
                <legend className="mb-2 text-sm font-medium text-fg">Include</legend>
                <div className="flex flex-wrap gap-2">
                  {(['incoming', 'outgoing'] as const).map((d) => (
                    <Chip key={d} on={form.directions.includes(d)} onClick={() => toggleDir(d)}>
                      {d === 'incoming' ? `${DIRECTION_LABEL.incoming}: licenses you sell` : `${DIRECTION_LABEL.outgoing}: licenses you pay for`}
                    </Chip>
                  ))}
                </div>
              </fieldset>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.06] px-5 py-4">
            {dirty && (
              <button className="btn btn-ghost" onClick={() => setForm(saved)} disabled={save.isPending}>
                Discard changes
              </button>
            )}
            <button className="btn btn-primary" onClick={() => void doSave()} disabled={!dirty || save.isPending || needsRecipient}>
              {save.isPending && <Spinner />} Save settings
            </button>
          </div>
        </Card>

        <div className="space-y-4">
          <Card delay={0.05}>
            <CardHeader title="Try it" subtitle={dirty ? 'Save your changes first' : 'Uses the saved recipients'} />
            <div className="space-y-3 p-5 pt-4">
              <ActionRow
                icon={Mail}
                title="Send a test e-mail"
                text="Checks that e-mail works and shows what reminders look like."
                button={
                  <button className="btn btn-ghost" onClick={() => void doTest()} disabled={dirty || !mail.configured || !saved.to.length || test.isPending}>
                    {test.isPending ? <Spinner /> : <Send className="size-4" />} Send test
                  </button>
                }
              />
              <ActionRow
                icon={BellRing}
                title="Send today's summary now"
                text="Sends any reminders due today without waiting for the scheduled time."
                button={
                  <button className="btn btn-ghost" onClick={() => void doRun()} disabled={dirty || !mail.configured || !saved.to.length || run.isPending}>
                    {run.isPending ? <Spinner /> : <Send className="size-4" />} Send now
                  </button>
                }
              />
              <p className="flex items-center gap-2 pt-1 text-xs text-fg-subtle">
                <Clock className="size-3.5" aria-hidden />
                {q.data.lastRunDate ? `Last summary check: ${fmtDate(parseIsoDate(q.data.lastRunDate))}` : 'No summary has been sent yet'}
              </p>
            </div>
          </Card>

          <Card delay={0.1}>
            <CardHeader title="Each license" />
            <p className="px-5 pb-5 pt-2 text-sm text-fg-muted">
              To e-mail about one license, press <Send className="inline size-3.5 align-[-2px]" aria-label="E-mail" /> on its row in <span className="text-fg">Licenses</span> or{' '}
              <span className="text-fg">Renewals</span>. You can change who it goes to and add CC each time.
            </p>
          </Card>
        </div>
      </div>

      <EmailLog />
    </>
  );
}

function EmailLog() {
  const log = useEmailLog();
  return (
    <Card className="mt-4" delay={0.15}>
      <CardHeader title="Sent e-mails" subtitle="The last 30 e-mails sent or attempted" />
      {log.isPending ? (
        <div className="grid place-items-center p-10">
          <Spinner />
        </div>
      ) : !log.data?.length ? (
        <EmptyState icon={Settings2} title="Nothing sent yet" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-white/[0.06] text-left text-xs text-fg-subtle">
                <th className="px-5 py-2.5 font-medium">When</th>
                <th className="px-3 py-2.5 font-medium">Type</th>
                <th className="px-3 py-2.5 font-medium">Subject</th>
                <th className="px-3 py-2.5 font-medium">Recipients</th>
                <th className="px-5 py-2.5 font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {log.data.map((e, i) => (
                <motion.tr key={e.id} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: Math.min(i * 0.02, 0.3) } }} className="border-b border-white/[0.04] align-top last:border-0">
                  <td className="tabular whitespace-nowrap px-5 py-3 text-fg-muted">{fmtDateTime(e.sentAt)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-fg-muted">{KIND_LABEL[e.kind]}</td>
                  <td className="max-w-72 px-3 py-3 text-fg">
                    <span className="line-clamp-2">{e.subject}</span>
                    {e.sentByEmail && <span className="text-xs text-fg-subtle">by {e.sentByEmail}</span>}
                  </td>
                  <td className="max-w-64 px-3 py-3 text-xs text-fg-muted">
                    <span className="break-all">{e.recipients.to.join(', ')}</span>
                    {e.recipients.cc.length > 0 && <span className="block break-all text-fg-subtle">CC {e.recipients.cc.join(', ')}</span>}
                  </td>
                  <td className="px-5 py-3">
                    {e.status === 'sent' ? (
                      <span className="inline-flex items-center gap-1.5 text-good">
                        <CircleCheck className="size-4" aria-hidden /> Sent
                      </span>
                    ) : (
                      <span className="inline-flex flex-col gap-0.5 text-critical">
                        <span className="inline-flex items-center gap-1.5">
                          <CircleX className="size-4" aria-hidden /> Failed
                        </span>
                        {e.error && <span className="max-w-56 text-xs text-fg-muted">{e.error}</span>}
                      </span>
                    )}
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Toggle({ checked, onChange, label, description, small }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; small?: boolean }) {
  const uid = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <label htmlFor={uid} className={cx('font-medium text-fg', small ? 'text-sm' : 'text-[15px]')}>
          {label}
        </label>
        {description && <p className="mt-0.5 text-xs text-fg-muted">{description}</p>}
      </div>
      <button
        id={uid}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('relative h-6 w-11 shrink-0 rounded-full border transition-colors', checked ? 'border-brand-blue/60 bg-brand-blue/80' : 'border-white/15 bg-white/[0.08]')}
      >
        <motion.span
          className="absolute left-0.5 top-0.5 size-[18px] rounded-full bg-white shadow"
          animate={{ x: checked ? 20 : 0 }}
          transition={{ type: 'spring', stiffness: 600, damping: 36 }}
        />
      </button>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
        on ? 'border-brand-blue/50 bg-brand-blue/15 text-fg' : 'border-white/10 bg-white/[0.03] text-fg-muted hover:text-fg',
      )}
    >
      {children}
    </button>
  );
}

function ActionRow({ icon: Icon, title, text, button }: { icon: typeof Mail; title: string; text: string; button: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
      <Icon className="size-5 shrink-0 text-brand-blue" aria-hidden />
      <div className="min-w-40 flex-1">
        <p className="text-sm font-medium text-fg">{title}</p>
        <p className="text-xs text-fg-muted">{text}</p>
      </div>
      {button}
    </div>
  );
}
