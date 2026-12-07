// Urmărirea erorilor pe server (Sentry SDK, compatibil GlitchTip). E activă doar cu `SENTRY_DSN`.
// `scrubEvent` elimină corpurile cererilor, cookie-urile, anteturile, adresele de e-mail și
// coordonatele înainte ca ceva să plece de pe server.
import type { ErrorEvent } from '@sentry/nextjs';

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

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const { request, ...rest } = event;
  delete rest.user;
  delete rest.server_name;
  const kept = request && { method: request.method, url: request.url?.split('?')[0] };
  return scrubValue({ ...rest, ...(kept && { request: kept }) }) as ErrorEvent;
}

export async function register(): Promise<void> {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  if (process.env.NEXT_RUNTIME !== 'nodejs' && process.env.NEXT_RUNTIME !== 'edge') return;
  const Sentry = await import('@sentry/nextjs');
  Sentry.init({
    dsn,
    environment: process.env.MONTARO_ENV,
    release: process.env.MONTARO_GIT_SHA,
    // Nimic personal nu e colectat de SDK; `beforeSend` e a doua barieră.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    beforeBreadcrumb: (crumb) => {
      const rest = { ...crumb };
      delete rest.data;
      return scrubValue(rest) as typeof crumb;
    },
  });
}

export async function onRequestError(
  ...args: Parameters<typeof import('@sentry/nextjs').captureRequestError>
): Promise<void> {
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import('@sentry/nextjs');
  Sentry.captureRequestError(...args);
}
