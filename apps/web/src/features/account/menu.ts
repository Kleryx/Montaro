/** The account menu. Each feature fills its own page; the menu itself stays fixed. */
export const ACCOUNT_MENU = [
  { key: 'profile', href: '/account' },
  { key: 'security', href: '/account/security' },
  { key: 'privacy', href: '/account/privacy' },
  { key: 'data', href: '/account/data' },
  { key: 'connections', href: '/account/connections' },
  { key: 'notifications', href: '/account/notifications' },
  { key: 'billing', href: '/account/billing' },
  { key: 'organization', href: '/account/organization' },
] as const;

export type AccountMenuKey = (typeof ACCOUNT_MENU)[number]['key'];

/** The menu entry a path belongs to: the longest matching prefix, so `/account/security/2fa` is Security. */
export function activeEntry(pathname: string): AccountMenuKey | null {
  let best: { key: AccountMenuKey; length: number } | null = null;
  for (const entry of ACCOUNT_MENU) {
    const matches = pathname === entry.href || pathname.startsWith(`${entry.href}/`);
    if (matches && (!best || entry.href.length > best.length)) {
      best = { key: entry.key, length: entry.href.length };
    }
  }
  return best?.key ?? null;
}
