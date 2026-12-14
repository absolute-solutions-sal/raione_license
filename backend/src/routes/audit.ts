import { Router } from 'express';
import { pool } from '../db.js';
import { AuditQuery } from '../lib/schemas.js';
import { requireRole } from '../auth/middleware.js';

export const auditRouter = Router();

auditRouter.get('/', requireRole('admin'), async (req, res) => {
  const { limit, before } = AuditQuery.parse(req.query);
  const { rows } = await pool.query(
    `SELECT id, at, user_email AS "userEmail", action, entity, entity_id AS "entityId", summary, changes, host(ip) AS ip
       FROM audit_log
      WHERE ($1::bigint IS NULL OR id < $1)
      ORDER BY id DESC
      LIMIT $2`,
    [before ?? null, limit],
  );
  res.json({ entries: rows, nextBefore: rows.length === limit ? rows[rows.length - 1].id : null });
});
