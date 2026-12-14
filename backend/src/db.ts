import pg from 'pg';
import { config } from './config.js';

// Return DATE columns as plain 'YYYY-MM-DD' strings. The default parser turns
// them into JS Dates at local midnight, which shifts days across time zones.
pg.types.setTypeParser(pg.types.builtins.DATE, (value: string) => value);
// BIGINT ids (audit log) are well inside the safe integer range for this app.
pg.types.setTypeParser(pg.types.builtins.INT8, (value: string) => Number(value));

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: config.poolMax,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  // Kill runaway queries instead of letting them pile up.
  statement_timeout: 15_000,
  application_name: 'raione-licenses-api',
});

pool.on('error', (err) => {
  console.error('[db] idle client error:', err.message);
});

export type Queryable = Pick<pg.PoolClient, 'query'>;

/** Run `fn` inside a transaction; commits on success, rolls back on any error. */
export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
