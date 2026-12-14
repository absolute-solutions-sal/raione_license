import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Builds the page's Content-Security-Policy from VITE_API_URL so the browser
 * may only talk to this site and the one API origin, and may only run the
 * scripts and styles shipped in the build. Added at build time only (the dev
 * server needs inline styles for hot reload).
 */
function contentSecurityPolicy(apiOrigin: string | null): Plugin {
  const connect = ["'self'", apiOrigin].filter(Boolean).join(' ');
  const https = apiOrigin === null || apiOrigin.startsWith('https://');
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${connect}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
    "require-trusted-types-for 'script'",
    "trusted-types 'none'",
    ...(https ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
  return {
    name: 'raione-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
    ],
  };
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const apiUrl = (env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

  let apiOrigin: string | null = null;
  if (apiUrl) {
    const url = new URL(apiUrl);
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !local) {
      throw new Error(`VITE_API_URL must use https:// (got ${apiUrl})`);
    }
    apiOrigin = url.origin;
  } else if (command === 'build' && mode === 'production' && !process.env.ALLOW_SAME_ORIGIN_API) {
    throw new Error(
      'VITE_API_URL is not set. In Vercel → Project → Settings → Environment Variables, ' +
        'set VITE_API_URL to your API address, e.g. https://licenses-api.raione.net',
    );
  }

  return {
    plugins: [react(), tailwindcss(), contentSecurityPolicy(apiOrigin)],
    build: {
      sourcemap: false,
      target: 'es2022',
    },
    server: {
      port: 5173,
      strictPort: true,
      // In development the API is reached through this proxy, so it is same-origin.
      proxy: { '/api': { target: 'http://localhost:4000', changeOrigin: false } },
    },
    preview: { port: 4173, strictPort: true },
  };
});
