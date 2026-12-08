// Urmărirea erorilor în browser (Sentry SDK, compatibil GlitchTip). E activă doar cu
// `NEXT_PUBLIC_SENTRY_DSN`. Aceeași eliminare a datelor personale ca pe server.
import * as Sentry from '@sentry/nextjs';

const REDACTED = '[Filtered]';
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const COORDINATE_PAIR_RE = /-?\d{1,3}\.\d{3,}\s*[,;]\s*-?\d{1,3}\.\d{3,}/g;
const SENSITIVE_KEYS = new Set([
  'email', 'e-mail', 'password', 'token', 'secret', 'authorization', 'cookie', 'set-cookie',
  'x-csrf-token', 'ip_address', 'lat', 'lon', 'lng', 'latitude', 'longitude', 'coordinates',
  'coords', 'location', 'geometry', 'geom', 'bbox', 'point', 'position',
]); // prettier-ignore

function scrubValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.replace(EMAIL_RE, REDACTED).replace(COORDINATE_PAIR_RE, REDACTED);
  }
  if (Array.isArray(value)) return value.map(scrubValue);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        SENSITIVE_KEYS.has(key.toLowerCase()) ? REDACTED : scrubValue(item),
      ]),
    );
  }
  return value;
}

function stripQuery(url: string | undefined): string | undefined {
  return url?.split('?')[0]?.split('#')[0];
}

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_MONTARO_ENV,
    // Nimic personal nu e colectat de SDK; `beforeSend` e a doua barieră.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    tracesSampleRate: 0,
    beforeSend: (event) => {
      const { request, ...rest } = event;
      delete rest.user;
      delete rest.server_name;
      const kept = request && { method: request.method, url: stripQuery(request.url) };
      return scrubValue({ ...rest, ...(kept && { request: kept }) }) as typeof event;
    },
    beforeBreadcrumb: (crumb) => {
      const rest = { ...crumb };
      delete rest.data;
      return scrubValue(rest) as typeof crumb;
    },
  });
}

export const onRouterTransitionStart = dsn ? Sentry.captureRouterTransitionStart : undefined;
