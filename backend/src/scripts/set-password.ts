/**
 * Resets an account's password from the server (e.g. if the only admin is locked out).
 * Also re-activates the account, clears its sign-in lockout and signs it out everywhere.
 *
 *   npm run user:password -- --email you@raione.net
 *   npm run user:password -- --email you@raione.net --generate
 */
import { pool, withTransaction } from '../db.js';
import { writeAudit } from '../lib/audit.js';
import { obtainPassword, parseArgs } from '../lib/cli.js';
import { hashPassword } from '../auth/passwords.js';

const args = parseArgs(process.argv.slice(2));

try {
  if (typeof args.email !== 'string') throw new Error('Usage: npm run user:password -- --email <email> [--generate]');
  const email = args.email.trim().toLowerCase();

  const found = await pool.query<{ id: string }>('SELECT id FROM users WHERE lower(email) = $1', [email]);
  const user = found.rows[0];
  if (!user) throw new Error(`No account for ${email}`);

  const { password, generated } = await obtainPassword(args);
  const passwordHash = await hashPassword(password);

  await withTransaction(async (db) => {
    await db.query(
      'UPDATE users SET password_hash = $1, is_active = true, password_changed_at = now(), updated_at = now() WHERE id = $2',
      [passwordHash, user.id],
    );
    await db.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
    await db.query('DELETE FROM login_throttle WHERE email = $1', [email]);
    await writeAudit(
      { action: 'user.updated', entity: 'user', entityId: user.id, summary: `Password reset for ${email} (command line)` },
      db,
    );
  });

  console.log(`Password updated for ${email}. All of their sessions were signed out.`);
  if (generated) console.log(`\n  Password: ${password}\n\nIt is shown only once.`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
