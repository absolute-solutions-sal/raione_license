import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import { config } from '../config.js';
import { pool } from '../db.js';
import { actor, diff, writeAudit } from '../lib/audit.js';
import { HttpError } from '../lib/errors.js';
import { isValidTimeZone } from '../lib/dates.js';
import { LimitQuery, ReminderSettingsInput, TestEmailInput, type ReminderSettings } from '../lib/schemas.js';
import { requireRole } from '../auth/middleware.js';
import { describeMailError, logEmail, sendMail } from '../mail/mailer.js';
import { renderTestEmail } from '../mail/templates.js';
import { runDigest } from '../reminders/engine.js';
import { getReminderSettings, getReminderState, saveReminderSettings } from '../reminders/settings.js';

export const settingsRouter = Router();

function scheduleText(s: ReminderSettings): string {
  const before = s.daysBefore.length ? `${s.daysBefore.join(', ')} day${s.daysBefore.length === 1 && s.daysBefore[0] === 1 ? '' : 's'} before` : '';
  const parts = [before, s.onDueDay ? 'on the due day' : '', s.overdueEveryDays ? `every ${s.overdueEveryDays} day${s.overdueEveryDays === 1 ? '' : 's'} while overdue` : 'once when overdue'];
  return `${parts.filter(Boolean).join(', ')}; sent daily at ${String(s.sendHour).padStart(2, '0')}:00 (${s.timezone})`;
}

/** Reminder settings. Editors read them too: they prefill the "send reminder" dialog. */
settingsRouter.get('/reminders', requireRole('admin', 'editor'), async (_req, res) => {
  const [settings, state] = await Promise.all([getReminderSettings(), getReminderState()]);
  res.json({
    settings,
    mail: { configured: config.mail.enabled, from: config.mail.from },
    lastRunDate: state.lastRunDate,
  });
});

settingsRouter.put('/reminders', requireRole('admin'), async (req, res) => {
  const input = ReminderSettingsInput.parse(req.body);
  if (!isValidTimeZone(input.timezone)) {
    throw new ZodError([{ code: 'custom', path: ['timezone'], message: 'Unknown time zone', input: input.timezone }]);
  }
  const before = await getReminderSettings();
  await saveReminderSettings(input, req.user!.id);
  const changes = diff(before as unknown as Record<string, unknown>, input as unknown as Record<string, unknown>);
  if (Object.keys(changes).length) {
    await writeAudit({ action: 'settings.reminders', entity: 'settings', entityId: 'reminders', summary: 'Changed e-mail reminder settings', changes, ...actor(req) });
  }
  res.json({ settings: input });
});

const testLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => `user:${req.user?.id ?? 'anon'}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many test e-mails. Try again later.' },
});

/** Sends a test message to the saved recipients (or the ones in the request). */
settingsRouter.post('/reminders/test', requireRole('admin'), testLimiter, async (req, res) => {
  const input = TestEmailInput.parse(req.body ?? {});
  const s = await getReminderSettings();
  const to = input.to ?? s.to;
  const cc = input.cc ?? s.cc;
  if (!to.length) throw new HttpError(400, 'Add at least one recipient first');

  const mail = renderTestEmail({ to, cc, senderName: req.user!.name, schedule: scheduleText(s) });
  try {
    await sendMail({ to, cc, ...mail });
  } catch (err) {
    const error = describeMailError(err);
    await logEmail({ kind: 'test', subject: mail.subject, to, cc, status: 'failed', error, sentBy: req.user!.id, sentByEmail: req.user!.email });
    throw new HttpError(502, `The test e-mail could not be sent: ${error}`);
  }
  await logEmail({ kind: 'test', subject: mail.subject, to, cc, status: 'sent', sentBy: req.user!.id, sentByEmail: req.user!.email });
  await writeAudit({ action: 'email.test', entity: 'settings', entityId: 'reminders', summary: `Sent a test e-mail to ${to.join(', ')}`, changes: { to, cc }, ...actor(req) });
  res.json({ ok: true });
});

/** Sends today's summary now instead of waiting for the scheduled hour. */
settingsRouter.post('/reminders/run', requireRole('admin'), testLimiter, async (req, res) => {
  const result = await runDigest({ userId: req.user!.id, email: req.user!.email });
  if (result.status === 'sent') {
    await writeAudit({ action: 'email.summary', entity: 'settings', entityId: 'reminders', summary: `Sent the renewal summary now (${result.count} item${result.count === 1 ? '' : 's'})`, ...actor(req) });
  }
  if (result.status === 'failed') throw new HttpError(502, `The summary could not be sent: ${result.error}`);
  res.json(result);
});

/** The last e-mails sent or attempted. */
settingsRouter.get('/email-log', requireRole('admin'), async (req, res) => {
  const { limit } = LimitQuery.parse(req.query);
  const { rows } = await pool.query(
    `SELECT id, sent_at AS "sentAt", kind, subject, recipients, status, error, sent_by_email AS "sentByEmail",
            cardinality(license_ids) AS "licenseCount"
       FROM email_log ORDER BY id DESC LIMIT $1`,
    [limit],
  );
  res.json({ entries: rows });
});
