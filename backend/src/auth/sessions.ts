import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { config } from '../config.js';
import { pool, type Queryable } from '../db.js';
import type { AuthUser } from '../types.js';

const { cookieName, secureCookie, absoluteMs, idleMinutes } = config.session;

export function hashToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

/** Creates a session row and returns the raw token (only ever sent to the browser, never stored). */
export async function createSession(userId: string, req: Request, db: Queryable = pool): Promise<string> {
  const token = randomBytes(32).toString('base64url'); // 256 bits of entropy
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at, ip, user_agent)
     VALUES ($1, $2, now() + make_interval(secs => $3), $4, $5)`,
    [hashToken(token), userId, absoluteMs / 1000, req.ip ?? null, (req.get('user-agent') ?? '').slice(0, 300)],
  );
  return token;
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(cookieName, token, {
    httpOnly: true, // not readable from JavaScript, so XSS cannot steal it
    secure: secureCookie, // HTTPS only
    sameSite: 'strict', // never sent on cross-site requests (CSRF)
    path: '/',
    maxAge: absoluteMs,
    priority: 'high',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(cookieName, { httpOnly: true, secure: secureCookie, sameSite: 'strict', path: '/' });
}

export function readSessionToken(req: Request): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== cookieName) continue;
    const value = part.slice(eq + 1).trim();
    // Our tokens are exactly 43 base64url characters; reject anything else outright.
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined;
  }
  return undefined;
}

/**
 * Resolves the session cookie to a user. A session is valid only while it is
 * inside both its absolute lifetime and the idle timeout, and its user is active.
 */
export async function findSessionUser(tokenHash: Buffer): Promise<{ user: AuthUser; lastSeenAt: Date } | null> {
  const { rows } = await pool.query<AuthUser & { last_seen_at: Date }>(
    `SELECT u.id, u.email, u.name, u.role, s.last_seen_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1
        AND u.is_active
        AND s.expires_at > now()
        AND s.last_seen_at > now() - make_interval(mins => $2)`,
    [tokenHash, idleMinutes],
  );
  const row = rows[0];
  if (!row) return null;
  return { user: { id: row.id, email: row.email, name: row.name, role: row.role }, lastSeenAt: row.last_seen_at };
}

export async function touchSession(tokenHash: Buffer): Promise<void> {
  await pool.query('UPDATE sessions SET last_seen_at = now() WHERE token_hash = $1', [tokenHash]);
}

export async function deleteSession(tokenHash: Buffer, db: Queryable = pool): Promise<void> {
  await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}

/** Signs a user out everywhere, optionally keeping one session (the one making the request). */
export async function deleteUserSessions(userId: string, keep?: Buffer, db: Queryable = pool): Promise<void> {
  if (keep) {
    await db.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [userId, keep]);
  } else {
    await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  }
}

/** Housekeeping: drop expired/idle sessions and stale login throttles. */
export async function purgeExpired(): Promise<void> {
  await pool.query(
    `DELETE FROM sessions
      WHERE expires_at <= now() OR last_seen_at <= now() - make_interval(mins => $1)`,
    [idleMinutes],
  );
  await pool.query(
    `DELETE FROM login_throttle
      WHERE updated_at < now() - interval '1 day' AND (locked_until IS NULL OR locked_until < now())`,
  );
}
