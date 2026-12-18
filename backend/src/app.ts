import express from 'express';
import { config } from './config.js';
import { pool } from './db.js';
import { errorHandler, notFound } from './lib/errors.js';
import { loadSession } from './auth/middleware.js';
import { apiLimiter, corsPolicy, csrfGuard, noStore, securityHeaders } from './security.js';
import { authRouter } from './routes/auth.js';
import { licensesRouter } from './routes/licenses.js';
import { usersRouter } from './routes/users.js';
import { auditRouter } from './routes/audit.js';
import { contactsRouter } from './routes/contacts.js';
import { productsRouter } from './routes/products.js';
import { renewalsRouter } from './routes/renewals.js';
import { settingsRouter } from './routes/settings.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);
  app.set('trust proxy', config.trustProxy);
  app.set('query parser', 'simple');

  // Access log: method, path, status, time, IP, user. Never bodies (they contain passwords).
  if (config.isProd || process.env.LOG_REQUESTS === '1') {
    app.use((req, res, next) => {
      const start = process.hrtime.bigint();
      res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        console.log(
          `${req.method} ${req.path} ${res.statusCode} ${ms.toFixed(0)}ms ip=${req.ip} user=${req.user?.id ?? '-'}`,
        );
      });
      next();
    });
  }

  app.use(securityHeaders);
  app.use(noStore);
  app.use(corsPolicy);
  app.use(apiLimiter);
  app.use(csrfGuard);
  app.use(express.json({ limit: '32kb', strict: true }));
  app.use(loadSession);

  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });
  app.use('/api/auth', authRouter);
  app.use('/api/licenses', licensesRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/contacts', contactsRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/renewals', renewalsRouter);
  app.use('/api/settings', settingsRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
