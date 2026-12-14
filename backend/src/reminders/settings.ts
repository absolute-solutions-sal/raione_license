import { pool, type Queryable } from '../db.js';
import { isValidTimeZone } from '../lib/dates.js';
import type { ReminderSettings } from '../lib/schemas.js';

/** Used until an admin saves the Settings page. Off until someone adds recipients. */
export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: false,
  to: [],
  cc: [],
  daysBefore: [30, 7, 1],
  onDueDay: true,
  overdueEveryDays: 7,
  sendHour: 9,
  timezone: 'Asia/Beirut',
  directions: ['incoming', 'outgoing'],
};

export async function getReminderSettings(db: Queryable = pool): Promise<ReminderSettings> {
  const { rows } = await db.query<{ value: Partial<ReminderSettings> }>(`SELECT value FROM app_settings WHERE key = 'reminders'`);
  const merged: ReminderSettings = { ...DEFAULT_REMINDER_SETTINGS, ...(rows[0]?.value ?? {}) };
  if (!isValidTimeZone(merged.timezone)) merged.timezone = DEFAULT_REMINDER_SETTINGS.timezone;
  return merged;
}

export async function saveReminderSettings(value: ReminderSettings, userId: string | null, db: Queryable = pool): Promise<void> {
  await db.query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ('reminders', $1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [JSON.stringify(value), userId],
  );
}

/** Scheduler bookkeeping: the last day the daily summary ran, and when to retry after a failure. */
export interface ReminderState {
  lastRunDate: string | null;
  retryAfter: number | null;
}

export async function getReminderState(db: Queryable = pool): Promise<ReminderState> {
  const { rows } = await db.query<{ value: Partial<ReminderState> }>(`SELECT value FROM app_settings WHERE key = 'reminders_state'`);
  return { lastRunDate: null, retryAfter: null, ...(rows[0]?.value ?? {}) };
}

export async function setReminderState(patch: Partial<ReminderState>, db: Queryable = pool): Promise<void> {
  const next = { ...(await getReminderState(db)), ...patch };
  await db.query(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('reminders_state', $1, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [JSON.stringify(next)],
  );
}
