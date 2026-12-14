import { Router } from 'express';
import { pool } from '../db.js';
import { LimitQuery } from '../lib/schemas.js';
import { requireAuth } from '../auth/middleware.js';

export const renewalsRouter = Router();

/** Most recent renewals across all licenses. */
renewalsRouter.get('/', requireAuth, async (req, res) => {
  const { limit } = LimitQuery.parse(req.query);
  const { rows } = await pool.query(
    `SELECT r.id, r.license_id AS "licenseId", r.renewed_on AS "renewedOn", r.due_date AS "dueDate",
            r.next_due_date AS "nextDueDate", r.amount::float8 AS amount, r.currency, r.note,
            u.name AS "createdByName", r.created_at AS "createdAt",
            l.name AS "licenseName", l.product, l.direction
       FROM license_renewals r
       JOIN licenses l ON l.id = r.license_id
       LEFT JOIN users u ON u.id = r.created_by
      ORDER BY r.created_at DESC
      LIMIT $1`,
    [limit],
  );
  res.json({ renewals: rows });
});
