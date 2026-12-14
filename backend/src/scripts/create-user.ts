/**
 * Creates a dashboard account. There is no public sign-up: accounts are made
 * here (the first admin) or by an admin on the Users page.
 *
 *   npm run user:create -- --email you@raione.net --name "Your Name" --role admin
 *   npm run user:create -- --email you@raione.net --name "Your Name" --role admin --generate
 */
import { pool } from '../db.js';
import { writeAudit } from '../lib/audit.js';
import { obtainPassword, parseArgs } from '../lib/cli.js';
import { CreateUserInput } from '../lib/schemas.js';
import { hashPassword } from '../auth/passwords.js';

const args = parseArgs(process.argv.slice(2));

try {
  if (typeof args.email !== 'string' || typeof args.name !== 'string') {
    throw new Error('Usage: npm run user:create -- --email <email> --name "<name>" [--role admin|editor|viewer] [--generate]');
  }
  const { password, generated } = await obtainPassword(args);
  const input = CreateUserInput.parse({
    email: args.email,
    name: args.name,
    role: typeof args.role === 'string' ? args.role : 'admin',
    password,
  });

  const exists = await pool.query('SELECT 1 FROM users WHERE lower(email) = $1', [input.email]);
  if (exists.rowCount) throw new Error(`An account for ${input.email} already exists. Use npm run user:password to reset it.`);

  const { rows } = await pool.query<{ id: string }>(
    'INSERT INTO users (email, name, role, password_hash) VALUES ($1, $2, $3, $4) RETURNING id',
    [input.email, input.name, input.role, await hashPassword(input.password)],
  );
  await writeAudit({
    action: 'user.created',
    entity: 'user',
    entityId: rows[0]!.id,
    summary: `Created ${input.role} account ${input.email} (command line)`,
  });

  console.log(`Created ${input.role} account for ${input.email}.`);
  if (generated) {
    console.log(`\n  Password: ${password}\n\nIt is shown only once. Sign in and change it under Account.`);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
