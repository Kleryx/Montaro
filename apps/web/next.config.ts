import path from 'node:path';

import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// Pe Vercel, `MONTARO_API_ORIGIN` (de ex. https://montaro-api.onrender.com) trimite `/api/*`
// spre API prin același domeniu, ca să meargă cookie-urile de sesiune, CSRF-ul și preview-urile.
const apiOrigin = process.env.MONTARO_API_ORIGIN?.replace(/\/+$/, '');

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

// Surse externe permise în CSP. Fiecare vine din configurare; ce lipsește nu se adaugă.
// - API: `NEXT_PUBLIC_API_URL` (gol când `MONTARO_API_ORIGIN` trimite `/api/*` pe același domeniu);
// - tile-uri, sprite și fonturi de hartă: `MONTARO_TILES_BASE_URL` (local implicit Martin, `:3001`);
// - fotografii: `MONTARO_MEDIA_PUBLIC_URL` (aceeași adresă ca `public_url` din API);
// - GlitchTip: originea din `NEXT_PUBLIC_SENTRY_DSN`.
const isDev = process.env.NODE_ENV !== 'production';
const apiSource = originOf(process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000');
const tilesSource = originOf(
  process.env.MONTARO_TILES_BASE_URL ?? (isDev ? 'http://localhost:3001' : ''),
);
const mediaSource = originOf(
  process.env.MONTARO_MEDIA_PUBLIC_URL ?? (isDev ? 'http://localhost:9000' : ''),
);
// Cloudflare Turnstile (căutarea AI fără cont, #742): scriptul și iframe-ul vin de aici.
const turnstileSource = 'https://challenges.cloudflare.com';
const glitchtipSource = originOf(process.env.NEXT_PUBLIC_SENTRY_DSN);
// Photos are uploaded with a presigned PUT straight to the S3 endpoint, a separate origin.
// `MONTARO_UPLOAD_ORIGINS` (comma-separated URLs) lists it. When it is not set, any https origin is
// allowed in `connect-src`, so uploads keep working; set it in production to close that gap.
const uploadSources = (process.env.MONTARO_UPLOAD_ORIGINS ?? '')
  .split(',')
  .map((value) => originOf(value.trim()));
const uploadFallback = uploadSources.every((value) => value === null) ? 'https:' : null;

type RemotePattern = NonNullable<NonNullable<NextConfig['images']>['remotePatterns']>[number];

// Images served through `next/image` (#751): the media bucket in R2 (the same address as the CSP's
// `img-src`; the browser only ever calls our own `/_next/image`, the server fetches the original).
function mediaPattern(): RemotePattern[] {
  if (!mediaSource) return [];
  const { protocol, hostname, port } = new URL(mediaSource);
  return [
    {
      protocol: protocol === 'http:' ? 'http' : 'https',
      hostname,
      port,
      pathname: '/**',
    },
  ];
}

function sources(...values: (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

export function contentSecurityPolicy(): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    // Next.js pune scripturi inline pentru hidratare; un nonce ar cere un proxy care rescrie
    // fiecare răspuns, deci rămâne `'unsafe-inline'` doar pentru scripturi. În dezvoltare,
    // React are nevoie și de `'unsafe-eval'`.
    'script-src': sources(
      "'self'",
      "'unsafe-inline'",
      isDev ? "'unsafe-eval'" : null,
      turnstileSource,
    ),
    // Widget-ul Cloudflare Turnstile (#742) rulează într-un iframe de pe această origine.
    'frame-src': sources("'self'", turnstileSource),
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': sources("'self'", 'data:', 'blob:', mediaSource, tilesSource),
    'font-src': ["'self'", 'data:'],
    'connect-src': sources(
      "'self'",
      // MapLibre loads the fade image around Romania (`@montaro/map-style`, mask) from a data: URL.
      'data:',
      apiSource,
      tilesSource,
      glitchtipSource,
      ...uploadSources,
      uploadFallback,
      isDev ? 'ws://localhost:3000' : null,
    ),
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy() },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=(self)' },
];

const nextConfig: NextConfig = {
  // Fără butonul „N” al Next.js în colțul paginii, în dezvoltare locală.
  devIndicators: false,
  reactStrictMode: true,
  // Imaginea Docker de producție rulează `server.js` din `.next/standalone`; rădăcina monorepo-ului
  // intră în urmărirea fișierelor ca să ajungă și pachetele `@montaro/*`.
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  // `next build` (și deploy-ul Vercel) verifică tipurile doar în codul aplicației, nu și în teste:
  // testele sunt înghețate până se ridică regula „Fără teste” din CLAUDE.md.
  typescript: { tsconfigPath: 'tsconfig.build.json' },
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: mediaPattern(),
    // The local MinIO of `make dev` is on localhost; the optimizer refuses private addresses unless allowed.
    dangerouslyAllowLocalIP: isDev,
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  ...(apiOrigin && {
    // Clientul cheamă API-ul relativ (`/api/v1/...`), pe același domeniu cu pagina.
    env: { NEXT_PUBLIC_API_URL: '' },
    async rewrites() {
      return [{ source: '/api/:path*', destination: `${apiOrigin}/api/:path*` }];
    },
  }),
};

export default withNextIntl(nextConfig);
