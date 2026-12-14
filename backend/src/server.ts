import { config } from './config.js';
import { pool } from './db.js';
import { createApp } from './app.js';
import { getDummyHash } from './auth/passwords.js';
import { purgeExpired } from './auth/sessions.js';
import { startReminderScheduler } from './reminders/engine.js';

async function main() {
  // Refuse to start against a database that has not been migrated.
  try {
    await pool.query('SELECT 1 FROM users LIMIT 1');
  } catch (err) {
    console.error('Database is not reachable or not migrated. Run `npm run migrate` first.\n', (err as Error).message);
    process.exit(1);
  }
  await getDummyHash();

  const app = createApp();
  const server = app.listen(config.port, config.host, () => {
    console.log(`rAIone licenses API listening on http://${config.host}:${config.port} (${config.isProd ? 'production' : 'development'})`);
    console.log(`Allowed origins: ${config.corsOrigins.join(', ')}`);
    console.log(
      config.mail.previewDir
        ? `E-mail: preview mode, written to ${config.mail.previewDir}`
        : config.mail.smtp
          ? `E-mail: via ${config.mail.smtp.host}:${config.mail.smtp.port} as ${config.mail.from}`
          : 'E-mail: not configured (reminders are off)',
    );
  });
  const stopReminders = startReminderScheduler();
  // Drop slow or stalled clients early (slowloris-style resource exhaustion).
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;

  const housekeeping = setInterval(() => {
    purgeExpired().catch((err) => console.error('[housekeeping]', err.message));
  }, 30 * 60 * 1000);
  housekeeping.unref();
  purgeExpired().catch(() => undefined);

  const shutdown = (signal: string) => {
    console.log(`${signal} received, shutting down`);
    clearInterval(housekeeping);
    stopReminders();
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
