import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import type pg from 'pg';
import { pool, withTransaction, type Queryable } from '../db.js';
import { actor, diff, writeAudit } from '../lib/audit.js';
import { HttpError } from '../lib/errors.js';
import { findOrCreateProduct } from '../lib/products.js';
import { LicenseInput, RenewInput, SendReminderInput, UuidParam } from '../lib/schemas.js';
import { daysBetween, dueDateOf, nextCycleDate, nextOccurrence, todayIn, type Cycle } from '../lib/dates.js';
import { requireAuth, requireRole } from '../auth/middleware.js';
import { describeMailError, logEmail, sendMail } from '../mail/mailer.js';
import { renderLicenseReminder } from '../mail/templates.js';
import { MAIL_LICENSE_COLUMNS, type MailLicenseRow } from '../reminders/engine.js';
import { getReminderSettings } from '../reminders/settings.js';

export const licensesRouter = Router();

// Column list with API (camelCase) aliases. Every query below is parameterised;
// no user input is ever concatenated into SQL.
const COLUMNS = `
  id, name, product, product_id AS "productId", direction,
  amount::float8 AS amount, currency,
  billing_cycle AS "billingCycle", pricing_status AS "pricingStatus",
  renewal_date AS "renewalDate", renewal_day AS "renewalDay", status,
  department, company, contact_number AS "contactNumber", notes,
  contact_id AS "contactId",
  (SELECT json_build_object('id', c.id, 'name', c.name, 'contactPerson', c.contact_person, 'email', c.email, 'phone', c.phone)
     FROM contacts c WHERE c.id = licenses.contact_id) AS contact,
  (SELECT max(r.renewed_on) FROM license_renewals r WHERE r.license_id = licenses.id) AS "lastRenewedOn",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

type LicenseRow = Record<string, unknown> & {
  id: string;
  name: string;
  product: string;
  status: string;
  amount: number | null;
  currency: string;
  billingCycle: Cycle | null;
  renewalDate: string | null;
  renewalDay: number | null;
};

const RENEWAL_COLUMNS = `
  r.id, r.license_id AS "licenseId", r.renewed_on AS "renewedOn", r.due_date AS "dueDate",
  r.next_due_date AS "nextDueDate", r.amount::float8 AS amount, r.currency, r.note,
  u.name AS "createdByName", r.created_at AS "createdAt"`;

/** The company's "today", in the time zone chosen for reminders. Pass the transaction's client when inside one. */
async function companyToday(db: Queryable = pool): Promise<string> {
  return todayIn((await getReminderSettings(db)).timezone);
}

/** A license as stored: always linked to a product from the product list. */
type ResolvedLicense = Omit<LicenseInput, 'product' | 'productId'> & { product: string; productId: string };

/**
 * Applies the rules that tie a license to the rest of the data:
 *  - the product comes from the product list and the license carries its name
 *    (a bare name is matched to the list, or added to it);
 *  - a linked contact must exist, and the license takes its name;
 *  - a monthly license with only a renewal day gets its next due date.
 */
async function normalise(input: LicenseInput, db: pg.PoolClient, req: Request): Promise<ResolvedLicense> {
  const { productId, product, ...rest } = input;
  let resolved: { id: string; name: string };
  if (productId) {
    const { rows } = await db.query<{ id: string; name: string }>('SELECT id, name FROM products WHERE id = $1', [productId]);
    if (!rows[0]) throw new HttpError(400, 'That product no longer exists. Pick another one.');
    resolved = rows[0];
  } else {
    const p = await findOrCreateProduct(db, product!, req.user!.id);
    if (p.created) {
      await writeAudit({ action: 'product.created', entity: 'product', entityId: p.id, summary: `Added product ${p.name}`, changes: { name: p.name }, ...actor(req) }, db);
    }
    resolved = p;
  }
  const out: ResolvedLicense = { ...rest, productId: resolved.id, product: resolved.name };
  if (out.contactId) {
    const { rows } = await db.query<{ name: string }>('SELECT name FROM contacts WHERE id = $1', [out.contactId]);
    if (!rows[0]) throw new HttpError(400, 'That contact no longer exists. Pick another one.');
    out.name = rows[0].name;
  }
  if (out.billingCycle === 'monthly' && !out.renewalDate && out.renewalDay) {
    out.renewalDate = nextOccurrence(out.renewalDay, await companyToday(db));
  }
  return out;
}

function toParams(v: ResolvedLicense) {
  return [
    v.name,
    v.product,
    v.direction,
    v.amount,
    v.currency,
    v.billingCycle,
    v.pricingStatus,
    v.renewalDate,
    v.renewalDay,
    v.status,
    v.department,
    v.company,
    v.contactNumber,
    v.notes,
    v.contactId,
    v.productId,
  ];
}

licensesRouter.get('/', requireAuth, async (_req, res) => {
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM licenses ORDER BY direction, lower(product), lower(name) LIMIT 10000`);
  res.json({ licenses: rows });
});

licensesRouter.post('/', requireRole('admin', 'editor'), async (req, res) => {
  const parsed = LicenseInput.parse(req.body);
  const created = await withTransaction(async (db) => {
    const input = await normalise(parsed, db, req);
    const { rows } = await db.query<LicenseRow>(
      `INSERT INTO licenses (name, product, direction, amount, currency, billing_cycle, pricing_status,
                             renewal_date, renewal_day, status, department, company, contact_number, notes,
                             contact_id, product_id, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$17)
       RETURNING ${COLUMNS}`,
      [...toParams(input), req.user!.id],
    );
    const row = rows[0]!;
    await writeAudit(
      { action: 'license.created', entity: 'license', entityId: row.id, summary: `Added ${row.product} for ${row.name}`, changes: input, ...actor(req) },
      db,
    );
    return row;
  });
  res.status(201).json({ license: created });
});

licensesRouter.put('/:id', requireRole('admin', 'editor'), async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  const parsed = LicenseInput.parse(req.body);
  const updated = await withTransaction(async (db) => {
    const before = await db.query<LicenseRow>(`SELECT ${COLUMNS} FROM licenses WHERE id = $1 FOR UPDATE`, [id]);
    if (!before.rows[0]) throw new HttpError(404, 'License not found');
    const input = await normalise(parsed, db, req);
    const { rows } = await db.query<LicenseRow>(
      `UPDATE licenses SET
         name = $1, product = $2, direction = $3, amount = $4, currency = $5, billing_cycle = $6,
         pricing_status = $7, renewal_date = $8, renewal_day = $9, status = $10, department = $11,
         company = $12, contact_number = $13, notes = $14, contact_id = $15, product_id = $16,
         updated_by = $17, updated_at = now()
       WHERE id = $18
       RETURNING ${COLUMNS}`,
      [...toParams(input), req.user!.id, id],
    );
    const row = rows[0]!;
    const changes = diff(before.rows[0], row);
    delete changes.contact;
    if (Object.keys(changes).length > 0) {
      await writeAudit(
        { action: 'license.updated', entity: 'license', entityId: id, summary: `Updated ${row.product} for ${row.name}`, changes, ...actor(req) },
        db,
      );
    }
    return row;
  });
  res.json({ license: updated });
});

/**
 * Records a renewal: what was paid, when, and the new due date (by default one
 * billing cycle after the current one). Kept as history on the license.
 */
licensesRouter.post('/:id/renew', requireRole('admin', 'editor'), async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  const input = RenewInput.parse(req.body ?? {});
  const today = await companyToday();

  const result = await withTransaction(async (db) => {
    const before = await db.query<LicenseRow>(`SELECT ${COLUMNS} FROM licenses WHERE id = $1 FOR UPDATE`, [id]);
    const lic = before.rows[0];
    if (!lic) throw new HttpError(404, 'License not found');

    const due = dueDateOf({ ...lic, status: 'active' }, today);
    const next = input.nextRenewalDate !== undefined ? input.nextRenewalDate : due ? nextCycleDate(lic, due) : null;
    if (!due && next === null) {
      throw new HttpError(400, 'This license has no renewal date. Set a next renewal date to record a renewal.');
    }
    const renewedOn = input.renewedOn ?? today;
    if (daysBetween(today, renewedOn) > 1) throw new HttpError(400, 'The renewal date cannot be in the future');
    const amount = input.amount !== undefined ? input.amount : lic.amount;

    const renewal = await db.query<{ id: string }>(
      `INSERT INTO license_renewals (license_id, renewed_on, due_date, next_due_date, amount, currency, note, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [id, renewedOn, due, next, amount, lic.currency, input.note, req.user!.id],
    );
    const { rows } = await db.query<LicenseRow>(
      `UPDATE licenses SET renewal_date = $1, updated_by = $2, updated_at = now() WHERE id = $3 RETURNING ${COLUMNS}`,
      [next, req.user!.id, id],
    );
    const row = rows[0]!;
    await writeAudit(
      {
        action: 'license.renewed',
        entity: 'license',
        entityId: id,
        summary: `Renewed ${row.product} for ${row.name}${next ? ` (next: ${next})` : ''}`,
        changes: { renewalDate: [due, next], renewedOn, amount, note: input.note },
        ...actor(req),
      },
      db,
    );
    const hist = await db.query(`SELECT ${RENEWAL_COLUMNS} FROM license_renewals r LEFT JOIN users u ON u.id = r.created_by WHERE r.id = $1`, [
      renewal.rows[0]!.id,
    ]);
    return { license: row, renewal: hist.rows[0] };
  });
  res.json(result);
});

/** Renewal history of one license, newest first. */
licensesRouter.get('/:id/renewals', requireAuth, async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  const { rows } = await pool.query(
    `SELECT ${RENEWAL_COLUMNS} FROM license_renewals r LEFT JOIN users u ON u.id = r.created_by
      WHERE r.license_id = $1 ORDER BY r.renewed_on DESC, r.created_at DESC LIMIT 200`,
    [id],
  );
  res.json({ renewals: rows });
});

// Per-user ceiling on hand-sent e-mails, so a compromised account cannot spam from the company address.
const remindLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => `user:${req.user?.id ?? 'anon'}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many e-mails sent in the last hour. Try again later.' },
});

/** Sends a reminder e-mail about one license to the addresses chosen in the dialog. */
licensesRouter.post('/:id/remind', requireRole('admin', 'editor'), remindLimiter, async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  const input = SendReminderInput.parse(req.body);
  const { rows } = await pool.query<MailLicenseRow>(
    `SELECT ${MAIL_LICENSE_COLUMNS} FROM licenses l LEFT JOIN contacts c ON c.id = l.contact_id WHERE l.id = $1`,
    [id],
  );
  const lic = rows[0];
  if (!lic) throw new HttpError(404, 'License not found');
  const today = await companyToday();
  const due = dueDateOf({ ...lic, status: 'active' }, today);
  if (!due) throw new HttpError(400, 'This license has no renewal date to remind about');

  const mail = renderLicenseReminder({ license: lic, due, days: daysBetween(today, due) }, { message: input.message, senderName: req.user!.name });
  try {
    await sendMail({ to: input.to, cc: input.cc, ...mail });
  } catch (err) {
    const error = describeMailError(err);
    await logEmail({ kind: 'license', subject: mail.subject, to: input.to, cc: input.cc, licenseIds: [id], status: 'failed', error, sentBy: req.user!.id, sentByEmail: req.user!.email });
    throw new HttpError(502, `The e-mail could not be sent: ${error}`);
  }
  await logEmail({ kind: 'license', subject: mail.subject, to: input.to, cc: input.cc, licenseIds: [id], status: 'sent', sentBy: req.user!.id, sentByEmail: req.user!.email });
  await writeAudit({
    action: 'email.sent',
    entity: 'license',
    entityId: id,
    summary: `E-mailed a reminder about ${lic.product} for ${lic.name}`,
    changes: { to: input.to, cc: input.cc },
    ...actor(req),
  });
  res.json({ ok: true });
});

licensesRouter.delete('/:id', requireRole('admin', 'editor'), async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  await withTransaction(async (db) => {
    const { rows } = await db.query<LicenseRow>(`DELETE FROM licenses WHERE id = $1 RETURNING ${COLUMNS}`, [id]);
    const row = rows[0];
    if (!row) throw new HttpError(404, 'License not found');
    // The full deleted record is kept in the audit log so it can be restored by hand.
    await writeAudit(
      { action: 'license.deleted', entity: 'license', entityId: id, summary: `Deleted ${row.product} for ${row.name}`, changes: row, ...actor(req) },
      db,
    );
  });
  res.status(204).end();
});
