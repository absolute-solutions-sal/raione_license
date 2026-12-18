import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { actor, diff, writeAudit } from '../lib/audit.js';
import { HttpError } from '../lib/errors.js';
import { ProductInput, UuidParam } from '../lib/schemas.js';
import { requireAuth, requireRole } from '../auth/middleware.js';

export const productsRouter = Router();

const COLUMNS = `
  id, name, notes,
  (SELECT count(*)::int FROM licenses l WHERE l.product_id = products.id) AS "licenseCount",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

type ProductRow = Record<string, unknown> & { id: string; name: string };

const duplicateName = (err: unknown) =>
  (err as { code?: string })?.code === '23505' ? new HttpError(409, 'A product with this name already exists') : err;

productsRouter.get('/', requireAuth, async (_req, res) => {
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM products ORDER BY lower(name) LIMIT 5000`);
  res.json({ products: rows });
});

productsRouter.post('/', requireRole('admin', 'editor'), async (req, res) => {
  const input = ProductInput.parse(req.body);
  const created = await withTransaction(async (db) => {
    const { rows } = await db
      .query<ProductRow>(
        `INSERT INTO products (name, notes, created_by, updated_by)
         VALUES ($1, $2, $3, $3)
         RETURNING ${COLUMNS}`,
        [input.name, input.notes, req.user!.id],
      )
      .catch((err) => {
        throw duplicateName(err);
      });
    const row = rows[0]!;
    await writeAudit({ action: 'product.created', entity: 'product', entityId: row.id, summary: `Added product ${row.name}`, changes: input, ...actor(req) }, db);
    return row;
  });
  res.status(201).json({ product: created });
});

productsRouter.put('/:id', requireRole('admin', 'editor'), async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  const input = ProductInput.parse(req.body);
  const updated = await withTransaction(async (db) => {
    const before = await db.query<ProductRow>(`SELECT ${COLUMNS} FROM products WHERE id = $1 FOR UPDATE`, [id]);
    if (!before.rows[0]) throw new HttpError(404, 'Product not found');
    const { rows } = await db
      .query<ProductRow>(
        `UPDATE products SET name = $1, notes = $2, updated_by = $3, updated_at = now()
          WHERE id = $4
          RETURNING ${COLUMNS}`,
        [input.name, input.notes, req.user!.id, id],
      )
      .catch((err) => {
        throw duplicateName(err);
      });
    // Licenses for this product carry its name.
    const renamed = await db.query(
      `UPDATE licenses SET product = $1, updated_by = $2, updated_at = now() WHERE product_id = $3 AND product <> $1`,
      [input.name, req.user!.id, id],
    );
    const row = rows[0]!;
    const changes = diff(before.rows[0], row);
    if (Object.keys(changes).length) {
      await writeAudit(
        {
          action: 'product.updated',
          entity: 'product',
          entityId: id,
          summary: `Updated product ${row.name}${renamed.rowCount ? ` (renamed on ${renamed.rowCount} license${renamed.rowCount === 1 ? '' : 's'})` : ''}`,
          changes,
          ...actor(req),
        },
        db,
      );
    }
    return row;
  });
  res.json({ product: updated });
});

productsRouter.delete('/:id', requireRole('admin', 'editor'), async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  await withTransaction(async (db) => {
    const used = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM licenses WHERE product_id = $1', [id]);
    const n = used.rows[0]?.n ?? 0;
    if (n > 0) {
      throw new HttpError(409, `This product is still on ${n} license${n === 1 ? '' : 's'}. Change or delete ${n === 1 ? 'it' : 'them'} first.`);
    }
    const { rows } = await db.query<ProductRow>(`DELETE FROM products WHERE id = $1 RETURNING ${COLUMNS}`, [id]);
    const row = rows[0];
    if (!row) throw new HttpError(404, 'Product not found');
    await writeAudit({ action: 'product.deleted', entity: 'product', entityId: id, summary: `Deleted product ${row.name}`, changes: row, ...actor(req) }, db);
  });
  res.status(204).end();
});
