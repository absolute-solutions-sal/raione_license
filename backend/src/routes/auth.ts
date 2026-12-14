import { Router } from 'express';
import { config } from '../config.js';
import { pool, withTransaction } from '../db.js';
import { actor, writeAudit } from '../lib/audit.js';
import { HttpError } from '../lib/errors.js';
import { ChangePasswordInput, LoginInput } from '../lib/schemas.js';
import { loginLimiter } from '../security.js';
import { requireAuth } from '../auth/middleware.js';
import { getDummyHash, hashPassword, verifyPassword } from '../auth/passwords.js';
import {
  clearSessionCookie,
  createSession,
  deleteSession,
  deleteUserSessions,
  setSessionCookie,
} from '../auth/sessions.js';

export const authRouter = Router();

const INVALID = 'Invalid e-mail or password';

authRouter.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = LoginInput.parse(req.body);

  // 1. Per-e-mail lockout (applies to unknown e-mails too, so it reveals nothing).
  const throttle = await pool.query<{ locked_until: Date | null }>(
    'SELECT locked_until FROM login_throttle WHERE email = $1',
    [email],
  );
  const lockedUntil = throttle.rows[0]?.locked_until;
  if (lockedUntil && lockedUntil.getTime() > Date.now()) {
    res.set('Retry-After', String(Math.ceil((lockedUntil.getTime() - Date.now()) / 1000)));
    throw new HttpError(429, 'Too many failed attempts. Try again later.');
  }

  // 2. Verify. Always run the hasher, even for unknown accounts (constant time).
  const { rows } = await pool.query<{
    id: string;
    email: string;
    name: string;
    role: 'admin' | 'editor' | 'viewer';
    password_hash: string;
    is_active: boolean;
  }>('SELECT id, email, name, role, password_hash, is_active FROM users WHERE lower(email) = $1', [email]);
  const user = rows[0];
  const passwordOk = await verifyPassword(user?.password_hash ?? (await getDummyHash()), password);

  if (!user || !passwordOk || !user.is_active) {
    const { maxFailures, lockMinutes } = config.login;
    await pool.query(
      `INSERT INTO login_throttle (email, failures, updated_at) VALUES ($1, 1, now())
       ON CONFLICT (email) DO UPDATE
         SET failures = login_throttle.failures + 1,
             updated_at = now(),
             locked_until = CASE WHEN login_throttle.failures + 1 >= $2
                                 THEN now() + make_interval(mins => $3)
                                 ELSE login_throttle.locked_until END`,
      [email, maxFailures, lockMinutes],
    );
    await writeAudit({
      action: 'auth.login_failed',
      summary: `Failed sign-in for ${email}`,
      userId: user?.id ?? null,
      userEmail: email,
      ip: req.ip ?? null,
    });
    throw new HttpError(401, INVALID);
  }

  // 3. Success: new session (old cookie, if any, is discarded: no session fixation).
  const token = await withTransaction(async (db) => {
    if (req.sessionTokenHash) await deleteSession(req.sessionTokenHash, db);
    await db.query('DELETE FROM login_throttle WHERE email = $1', [email]);
    await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
    const t = await createSession(user.id, req, db);
    await writeAudit(
      { action: 'auth.login', summary: `${user.email} signed in`, userId: user.id, userEmail: user.email, ip: req.ip ?? null },
      db,
    );
    return t;
  });

  setSessionCookie(res, token);
  res.json({ user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});

authRouter.post('/logout', async (req, res) => {
  if (req.sessionTokenHash) {
    await deleteSession(req.sessionTokenHash);
    await writeAudit({ action: 'auth.logout', summary: `${req.user?.email} signed out`, ...actor(req) });
  }
  clearSessionCookie(res);
  res.status(204).end();
});

// Session probe for the dashboard: { user: null } when signed out (not a 401, so
// the browser console stays clean). Everything else still requires a session.
authRouter.get('/me', (req, res) => {
  res.json({ user: req.user ?? null });
});

authRouter.post('/password', requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = ChangePasswordInput.parse(req.body);
  const me = req.user!;

  const { rows } = await pool.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [me.id]);
  if (!rows[0] || !(await verifyPassword(rows[0].password_hash, currentPassword))) {
    throw new HttpError(400, 'Current password is incorrect', { field: 'currentPassword' });
  }
  if (newPassword.toLowerCase().includes(me.email.split('@')[0]!.toLowerCase())) {
    throw new HttpError(400, 'Password must not contain your e-mail name', { field: 'newPassword' });
  }

  const newHash = await hashPassword(newPassword);
  await withTransaction(async (db) => {
    await db.query('UPDATE users SET password_hash = $1, password_changed_at = now(), updated_at = now() WHERE id = $2', [
      newHash,
      me.id,
    ]);
    // Sign out every other device; keep the session that made the change.
    await deleteUserSessions(me.id, req.sessionTokenHash, db);
    await writeAudit({ action: 'auth.password_changed', summary: `${me.email} changed their password`, ...actor(req) }, db);
  });
  res.status(204).end();
});
