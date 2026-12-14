import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { actor, diff, writeAudit } from '../lib/audit.js';
import { HttpError } from '../lib/errors.js';
import { LicenseInput, UuidParam } from '../lib/schemas.js';
import { requireAuth, requireRole } from '../auth/middleware.js';

export const licensesRouter = Router();

// Column list with API (camelCase) aliases. Every query below is parameterised;
// no user input is ever concatenated into SQL.
const COLUMNS = `
  id, name, product, direction,
  amount::float8 AS amount, currency,
  billing_cycle AS "billingCycle", pricing_status AS "pricingStatus",
  renewal_date AS "renewalDate", renewal_day AS "renewalDay", status,
  department, company, contact_number AS "contactNumber", notes,
  created_at AS "createdAt", updated_at AS "updatedAt"`;

type LicenseRow = Record<string, unknown> & { id: string; name: string; product: string };

function toParams(v: LicenseInput) {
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
  ];
}

licensesRouter.get('/', requireAuth, async (_req, res) => {
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM licenses ORDER BY direction, lower(product), lower(name) LIMIT 10000`);
  res.json({ licenses: rows });
});

licensesRouter.post('/', requireRole('admin', 'editor'), async (req, res) => {
  const input = LicenseInput.parse(req.body);
  const created = await withTransaction(async (db) => {
    const { rows } = await db.query<LicenseRow>(
      `INSERT INTO licenses (name, product, direction, amount, currency, billing_cycle, pricing_status,
                             renewal_date, renewal_day, status, department, company, contact_number, notes,
                             created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$15)
       RETURNING ${COLUMNS}`,
      [...toParams(input), req.user!.id],
    );
    const row = rows[0]!;
    await writeAudit(
      {
        action: 'license.created',
        entity: 'license',
        entityId: row.id,
        summary: `Added ${row.product} for ${row.name}`,
        changes: input,
        ...actor(req),
      },
      db,
    );
    return row;
  });
  res.status(201).json({ license: created });
});

licensesRouter.put('/:id', requireRole('admin', 'editor'), async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  const input = LicenseInput.parse(req.body);
  const updated = await withTransaction(async (db) => {
    const before = await db.query<LicenseRow>(`SELECT ${COLUMNS} FROM licenses WHERE id = $1 FOR UPDATE`, [id]);
    if (!before.rows[0]) throw new HttpError(404, 'License not found');
    const { rows } = await db.query<LicenseRow>(
      `UPDATE licenses SET
         name = $1, product = $2, direction = $3, amount = $4, currency = $5, billing_cycle = $6,
         pricing_status = $7, renewal_date = $8, renewal_day = $9, status = $10, department = $11,
         company = $12, contact_number = $13, notes = $14, updated_by = $15, updated_at = now()
       WHERE id = $16
       RETURNING ${COLUMNS}`,
      [...toParams(input), req.user!.id, id],
    );
    const row = rows[0]!;
    const changes = diff(before.rows[0], row);
    if (Object.keys(changes).length > 0) {
      await writeAudit(
        {
          action: 'license.updated',
          entity: 'license',
          entityId: id,
          summary: `Updated ${row.product} for ${row.name}`,
          changes,
          ...actor(req),
        },
        db,
      );
    }
    return row;
  });
  res.json({ license: updated });
});

const CYCLE_INTERVAL: Record<string, string> = {
  monthly: '1 month',
  quarterly: '3 months',
  annual: '1 year',
};

/** Marks a license as renewed by moving its renewal date forward one billing cycle. */
licensesRouter.post('/:id/renew', requireRole('admin', 'editor'), async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  const updated = await withTransaction(async (db) => {
    const before = await db.query<LicenseRow & { billingCycle: string | null; renewalDate: string | null }>(
      `SELECT ${COLUMNS} FROM licenses WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const lic = before.rows[0];
    if (!lic) throw new HttpError(404, 'License not found');
    const interval = lic.billingCycle ? CYCLE_INTERVAL[lic.billingCycle] : undefined;
    if (!interval || !lic.renewalDate) {
      throw new HttpError(400, 'This license has no renewal date and recurring cycle to advance');
    }
    const { rows } = await db.query<LicenseRow & { renewalDate: string }>(
      `UPDATE licenses
          SET renewal_date = (renewal_date + $1::interval)::date, updated_by = $2, updated_at = now()
        WHERE id = $3
        RETURNING ${COLUMNS}`,
      [interval, req.user!.id, id],
    );
    const row = rows[0]!;
    await writeAudit(
      {
        action: 'license.renewed',
        entity: 'license',
        entityId: id,
        summary: `Renewed ${row.product} for ${row.name} (next: ${row.renewalDate})`,
        changes: { renewalDate: [lic.renewalDate, row.renewalDate] },
        ...actor(req),
      },
      db,
    );
    return row;
  });
  res.json({ license: updated });
});

licensesRouter.delete('/:id', requireRole('admin', 'editor'), async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  await withTransaction(async (db) => {
    const { rows } = await db.query<LicenseRow>(`DELETE FROM licenses WHERE id = $1 RETURNING ${COLUMNS}`, [id]);
    const row = rows[0];
    if (!row) throw new HttpError(404, 'License not found');
    // The full deleted record is kept in the audit log so it can be restored by hand.
    await writeAudit(
      {
        action: 'license.deleted',
        entity: 'license',
        entityId: id,
        summary: `Deleted ${row.product} for ${row.name}`,
        changes: row,
        ...actor(req),
      },
      db,
    );
  });
  res.status(204).end();
});
