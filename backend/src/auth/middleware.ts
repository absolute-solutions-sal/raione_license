import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Role } from '../types.js';
import { clearSessionCookie, findSessionUser, hashToken, readSessionToken, touchSession } from './sessions.js';

const TOUCH_EVERY_MS = 60_000;

/** Attaches req.user when the request carries a valid session cookie. Never rejects by itself. */
export const loadSession: RequestHandler = async (req, res, next) => {
  const token = readSessionToken(req);
  if (!token) return next();

  const tokenHash = hashToken(token);
  const found = await findSessionUser(tokenHash);
  if (!found) {
    clearSessionCookie(res);
    return next();
  }
  req.user = found.user;
  req.sessionTokenHash = tokenHash;
  // Sliding idle timeout, written at most once a minute to keep DB writes low.
  if (Date.now() - found.lastSeenAt.getTime() > TOUCH_EVERY_MS) await touchSession(tokenHash);
  next();
};

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  next();
}

/** Allows the request only for the listed roles (implies requireAuth). */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: 'Not signed in' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to do that' });
      return;
    }
    next();
  };
}
