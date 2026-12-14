import { z } from 'zod';

/**
 * All runtime configuration comes from environment variables and is validated
 * once at startup. A bad or missing value stops the process immediately instead
 * of running with an unsafe default.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  PG_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  // Comma separated list of exact frontend origins allowed to call the API.
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  // Express "trust proxy" value. "loopback" = nginx on the same machine.
  TRUST_PROXY: z.string().default('loopback'),
  SESSION_ABSOLUTE_HOURS: z.coerce.number().min(1).max(720).default(12),
  SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),
  LOGIN_MAX_FAILURES: z.coerce.number().int().min(3).max(20).default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
});

function loadConfig() {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    console.error(`Invalid environment configuration:\n${issues}`);
    process.exit(1);
  }
  const env = parsed.data;
  const isProd = env.NODE_ENV === 'production';

  const corsOrigins = env.CORS_ORIGINS.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  for (const origin of corsOrigins) {
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      console.error(`CORS_ORIGINS contains an invalid URL: ${origin}`);
      process.exit(1);
    }
    if (url.origin !== origin) {
      console.error(`CORS_ORIGINS entries must be bare origins (scheme://host[:port]), got: ${origin}`);
      process.exit(1);
    }
    if (isProd && url.protocol !== 'https:') {
      console.error(`In production every CORS origin must use https, got: ${origin}`);
      process.exit(1);
    }
  }

  let trustProxy: string | number | boolean = env.TRUST_PROXY;
  if (/^\d+$/.test(env.TRUST_PROXY)) trustProxy = Number(env.TRUST_PROXY);
  if (env.TRUST_PROXY === 'false') trustProxy = false;
  if (env.TRUST_PROXY === 'true') {
    console.error('TRUST_PROXY=true trusts any client-supplied X-Forwarded-For header. Use "loopback" or a hop count.');
    process.exit(1);
  }

  return {
    isProd,
    host: env.HOST,
    port: env.PORT,
    databaseUrl: env.DATABASE_URL,
    poolMax: env.PG_POOL_MAX,
    corsOrigins,
    trustProxy,
    session: {
      // The __Host- prefix makes browsers refuse the cookie unless it is Secure,
      // host-only (no Domain) and Path=/, so it cannot be set or read by sibling subdomains.
      cookieName: isProd ? '__Host-raione_session' : 'raione_session',
      secureCookie: isProd,
      absoluteMs: env.SESSION_ABSOLUTE_HOURS * 60 * 60 * 1000,
      idleMinutes: env.SESSION_IDLE_MINUTES,
    },
    login: {
      maxFailures: env.LOGIN_MAX_FAILURES,
      lockMinutes: env.LOGIN_LOCK_MINUTES,
    },
  } as const;
}

export const config = loadConfig();
