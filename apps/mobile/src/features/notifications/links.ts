import { WEB_URL } from '@/features/auth/config';

/** Where a tapped notification leads: a screen of the app, a page in the browser, or nowhere. */
export type NotificationTarget = { kind: 'app'; path: string } | { kind: 'browser'; url: string };

/** Pages of the website that have their own screen in the app. */
const APP_ROUTES: readonly { web: RegExp; app: (slug: string) => string }[] = [
  { web: /^\/trails\/([^/?#]+)\/?$/, app: (slug) => `/trail/${slug}` },
];
const DEEP_LINK = /^montaro:\/\/(trail\/[^/?#]+)\/?$/;

function appPath(path: string): string | null {
  for (const route of APP_ROUTES) {
    const match = route.web.exec(path);
    if (match?.[1]) return route.app(match[1]);
  }
  return null;
}

/**
 * Turns the `url` sent with a notification into a target. Trail pages open in the app; other
 * website pages (such as trip plans, which have no screen in the app yet) open in the browser.
 * Anything that is not an http(s) or `montaro://` link is ignored.
 */
export function resolveNotificationUrl(url: unknown, webUrl = WEB_URL): NotificationTarget | null {
  if (typeof url !== 'string' || url === '') return null;
  const deep = DEEP_LINK.exec(url);
  if (deep?.[1]) return { kind: 'app', path: `/${deep[1]}` };
  if (!/^https?:\/\//i.test(url)) return null;
  const base = webUrl.replace(/\/+$/, '');
  if (url === base || url.startsWith(`${base}/`)) {
    const path = url.slice(base.length).split(/[?#]/)[0] ?? '';
    const local = path.replace(/^\/en(?=\/|$)/, '') || '/';
    const inApp = appPath(local);
    if (inApp) return { kind: 'app', path: inApp };
  }
  return { kind: 'browser', url };
}
