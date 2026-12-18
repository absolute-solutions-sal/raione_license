import type { Queryable } from '../db.js';

export interface ProductRef {
  id: string;
  name: string;
  /** True when this call added the product to the list. */
  created: boolean;
}

/**
 * The product called `name` (letter case ignored), added to the product list
 * if there is none yet. Safe against two requests adding the same name at once.
 */
export async function findOrCreateProduct(db: Queryable, name: string, userId: string | null): Promise<ProductRef> {
  const found = await db.query<{ id: string; name: string }>('SELECT id, name FROM products WHERE lower(name) = lower($1)', [name]);
  if (found.rows[0]) return { ...found.rows[0], created: false };
  // xmax = 0 only on a freshly inserted row, not on one the conflict clause hit.
  const { rows } = await db.query<{ id: string; name: string; created: boolean }>(
    `INSERT INTO products (name, created_by, updated_by) VALUES ($1, $2, $2)
     ON CONFLICT ((lower(name))) DO UPDATE SET name = products.name
     RETURNING id, name, (xmax = 0) AS created`,
    [name, userId],
  );
  return rows[0]!;
}
