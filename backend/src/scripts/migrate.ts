import { pool } from '../db.js';
import { runMigrations } from '../lib/migrations.js';

try {
  const applied = await runMigrations();
  console.log(applied === 0 ? 'Database is up to date.' : `Applied ${applied} migration(s).`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
