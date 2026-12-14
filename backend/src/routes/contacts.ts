import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { actor, diff, writeAudit } from '../lib/audit.js';
import { HttpError } from '../lib/errors.js';
import { ContactInput, UuidParam } from '../lib/schemas.js';
import { requireAuth, requireRole } from '../auth/middleware.js';

export const contactsRouter = Router();

const COLUMNS = `
  id, name, contact_person AS "contactPerson", email, phone, notes,
  (SELECT count(*)::int FROM licenses l WHERE l.contact_id = contacts.id) AS "licenseCount",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

type ContactRow = Record<string, unknown> & { id: string; name: string };

const duplicateName = (err: unknown) =>
  (err as { code?: string; constraint?: string })?.code === '23505'
    ? new HttpError(409, 'A contact with this name already exists')
    : err;

contactsRouter.get('/', requireAuth, async (_req, res) => {
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM contacts ORDER BY lower(name) LIMIT 5000`);
  res.json({ contacts: rows });
});

contactsRouter.post('/', requireRole('admin', 'editor'), async (req, res) => {
  const input = ContactInput.parse(req.body);
  const created = await withTransaction(async (db) => {
    const { rows } = await db
      .query<ContactRow>(
        `INSERT INTO contacts (name, contact_person, email, phone, notes, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $6)
         RETURNING ${COLUMNS}`,
        [input.name, input.contactPerson, input.email, input.phone, input.notes, req.user!.id],
      )
      .catch((err) => {
        throw duplicateName(err);
      });
    const row = rows[0]!;
    await writeAudit({ action: 'contact.created', entity: 'contact', entityId: row.id, summary: `Added contact ${row.name}`, changes: input, ...actor(req) }, db);
    return row;
  });
  res.status(201).json({ contact: created });
});

contactsRouter.put('/:id', requireRole('admin', 'editor'), async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  const input = ContactInput.parse(req.body);
  const updated = await withTransaction(async (db) => {
    const before = await db.query<ContactRow>(`SELECT ${COLUMNS} FROM contacts WHERE id = $1 FOR UPDATE`, [id]);
    if (!before.rows[0]) throw new HttpError(404, 'Contact not found');
    const { rows } = await db
      .query<ContactRow>(
        `UPDATE contacts SET name = $1, contact_person = $2, email = $3, phone = $4, notes = $5,
                updated_by = $6, updated_at = now()
          WHERE id = $7
          RETURNING ${COLUMNS}`,
        [input.name, input.contactPerson, input.email, input.phone, input.notes, req.user!.id, id],
      )
      .catch((err) => {
        throw duplicateName(err);
      });
    // Licenses sold to this client carry its name.
    const renamed = await db.query(
      `UPDATE licenses SET name = $1, updated_by = $2, updated_at = now() WHERE contact_id = $3 AND name <> $1`,
      [input.name, req.user!.id, id],
    );
    const row = rows[0]!;
    const changes = diff(before.rows[0], row);
    if (Object.keys(changes).length) {
      await writeAudit(
        {
          action: 'contact.updated',
          entity: 'contact',
          entityId: id,
          summary: `Updated contact ${row.name}${renamed.rowCount ? ` (renamed on ${renamed.rowCount} license${renamed.rowCount === 1 ? '' : 's'})` : ''}`,
          changes,
          ...actor(req),
        },
        db,
      );
    }
    return row;
  });
  res.json({ contact: updated });
});

contactsRouter.delete('/:id', requireRole('admin', 'editor'), async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  await withTransaction(async (db) => {
    const used = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM licenses WHERE contact_id = $1', [id]);
    const n = used.rows[0]?.n ?? 0;
    if (n > 0) {
      throw new HttpError(409, `This contact still has ${n} license${n === 1 ? '' : 's'}. Move or delete ${n === 1 ? 'it' : 'them'} first.`);
    }
    const { rows } = await db.query<ContactRow>(`DELETE FROM contacts WHERE id = $1 RETURNING ${COLUMNS}`, [id]);
    const row = rows[0];
    if (!row) throw new HttpError(404, 'Contact not found');
    await writeAudit({ action: 'contact.deleted', entity: 'contact', entityId: id, summary: `Deleted contact ${row.name}`, changes: row, ...actor(req) }, db);
  });
  res.status(204).end();
});
