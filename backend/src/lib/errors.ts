import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: 'Not found' });
};

/**
 * Final error handler. Clients only ever see a short, generic message; the
 * real error (stack, SQL, etc.) is logged on the server and never returned.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (res.headersSent) return;

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Invalid input',
      fields: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) });
    return;
  }
  // body-parser errors (malformed JSON, payload too large, wrong charset)
  const status = typeof err?.status === 'number' ? err.status : typeof err?.statusCode === 'number' ? err.statusCode : 500;
  if (status >= 400 && status < 500) {
    res.status(status).json({ error: status === 413 ? 'Request too large' : 'Bad request' });
    return;
  }
  // Unique-constraint violation
  if (err?.code === '23505') {
    res.status(409).json({ error: 'That record already exists' });
    return;
  }
  // Foreign-key violation: the record is still referenced elsewhere
  if (err?.code === '23503') {
    res.status(409).json({ error: 'That record is still in use' });
    return;
  }

  console.error(`[error] ${req.method} ${req.originalUrl}:`, err);
  res.status(500).json({ error: 'Something went wrong' });
};
