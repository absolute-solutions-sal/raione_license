import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { actor, writeAudit } from '../lib/audit.js';
import { HttpError } from '../lib/errors.js';
import { CreateUserInput, UpdateUserInput, UuidParam } from '../lib/schemas.js';
import { requireRole } from '../auth/middleware.js';
import { hashPassword } from '../auth/passwords.js';
import { deleteUserSessions } from '../auth/sessions.js';

export const usersRouter = Router();
usersRouter.use(requireRole('admin'));

// password_hash is never selected into an API response.
const COLUMNS = `id, email, name, role, is_active AS "isActive", last_login_at AS "lastLoginAt", created_at AS "createdAt"`;

usersRouter.get('/', async (_req, res) => {
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM users ORDER BY is_active DESC, lower(name)`);
  res.json({ users: rows });
});

usersRouter.post('/', async (req, res) => {
  const input = CreateUserInput.parse(req.body);
  const passwordHash = await hashPassword(input.password);
  const user = await withTransaction(async (db) => {
    const { rows } = await db.query<{ id: string; email: string }>(
      `INSERT INTO users (email, name, role, password_hash) VALUES ($1, $2, $3, $4) RETURNING ${COLUMNS}`,
      [input.email, input.name, input.role, passwordHash],
    );
    const row = rows[0]!;
    await writeAudit(
      {
        action: 'user.created',
        entity: 'user',
        entityId: row.id,
        summary: `Created ${input.role} account ${input.email}`,
        changes: { email: input.email, name: input.name, role: input.role },
        ...actor(req),
      },
      db,
    );
    return row;
  });
  res.status(201).json({ user });
});

usersRouter.patch('/:id', async (req, res) => {
  const { id } = UuidParam.parse(req.params);
  const input = UpdateUserInput.parse(req.body);

  // Admins cannot lock themselves out by demoting or disabling their own account.
  if (id === req.user!.id && (input.role !== undefined || input.isActive === false)) {
    throw new HttpError(400, 'You cannot change your own role or disable your own account');
  }
  const passwordHash = input.password ? await hashPassword(input.password) : null;

  const user = await withTransaction(async (db) => {
    const before = await db.query<{ email: string; name: string; role: string; isActive: boolean }>(
      `SELECT ${COLUMNS} FROM users WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const prev = before.rows[0];
    if (!prev) throw new HttpError(404, 'User not found');

    const { rows } = await db.query(
      `UPDATE users SET
         name = COALESCE($1, name),
         role = COALESCE($2, role),
         is_active = COALESCE($3, is_active),
         password_hash = COALESCE($4, password_hash),
         password_changed_at = CASE WHEN $4::text IS NULL THEN password_changed_at ELSE now() END,
         updated_at = now()
       WHERE id = $5
       RETURNING ${COLUMNS}`,
      [input.name ?? null, input.role ?? null, input.isActive ?? null, passwordHash, id],
    );

    // A reset password or a disabled account ends every existing session at once.
    if (passwordHash || input.isActive === false) await deleteUserSessions(id, undefined, db);

    const changes: Record<string, unknown> = {};
    if (input.name !== undefined && input.name !== prev.name) changes.name = [prev.name, input.name];
    if (input.role !== undefined && input.role !== prev.role) changes.role = [prev.role, input.role];
    if (input.isActive !== undefined && input.isActive !== prev.isActive) changes.isActive = [prev.isActive, input.isActive];
    if (passwordHash) changes.password = 'reset';

    await writeAudit(
      { action: 'user.updated', entity: 'user', entityId: id, summary: `Updated account ${prev.email}`, changes, ...actor(req) },
      db,
    );
    return rows[0];
  });
  res.json({ user });
});
