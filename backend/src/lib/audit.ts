import type { Request } from 'express';
import { pool, type Queryable } from '../db.js';

export interface AuditEntry {
  action: string;
  entity?: string;
  entityId?: string;
  summary?: string;
  changes?: unknown;
  userId?: string | null;
  userEmail?: string | null;
  ip?: string | null;
}

export async function writeAudit(entry: AuditEntry, db: Queryable = pool): Promise<void> {
  await db.query(
    `INSERT INTO audit_log (user_id, user_email, action, entity, entity_id, summary, changes, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      entry.userId ?? null,
      entry.userEmail ?? null,
      entry.action,
      entry.entity ?? null,
      entry.entityId ?? null,
      entry.summary?.slice(0, 500) ?? null,
      entry.changes === undefined ? null : JSON.stringify(entry.changes),
      entry.ip ?? null,
    ],
  );
}

/** Audit fields taken from the signed-in user and the request. */
export function actor(req: Request): Pick<AuditEntry, 'userId' | 'userEmail' | 'ip'> {
  return { userId: req.user?.id ?? null, userEmail: req.user?.email ?? null, ip: req.ip ?? null };
}

/** Field-level diff of two flat records: { field: [before, after] } for every changed field. */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  const changes: Record<string, [unknown, unknown]> = {};
  for (const key of Object.keys(after)) {
    if (key === 'updatedAt' || key === 'updatedBy') continue;
    const a = before[key] ?? null;
    const b = after[key] ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b)) changes[key] = [a, b];
  }
  return changes;
}
