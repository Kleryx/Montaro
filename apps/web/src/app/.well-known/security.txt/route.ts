// RFC 9116 `security.txt`: where to report a vulnerability. `Expires` is always one year ahead.
import { siteUrl } from '@/features/seo/site';

export const dynamic = 'force-dynamic';

const REPOSITORY = 'https://github.com/Kleryx/Montaro';
// Private vulnerability reports on GitHub, unless `MONTARO_SECURITY_CONTACT` (a `mailto:` or https
// URL) says otherwise.
const DEFAULT_CONTACT = `${REPOSITORY}/security/advisories/new`;
const DEFAULT_POLICY = `${REPOSITORY}/blob/main/docs/operare/securitate.md`;

export function GET(): Response {
  const expires = new Date();
  expires.setUTCFullYear(expires.getUTCFullYear() + 1);
  const body = [
    `Contact: ${process.env.MONTARO_SECURITY_CONTACT || DEFAULT_CONTACT}`,
    `Expires: ${expires.toISOString()}`,
    'Preferred-Languages: ro, en',
    `Policy: ${process.env.MONTARO_SECURITY_POLICY_URL || DEFAULT_POLICY}`,
    `Canonical: ${siteUrl()}/.well-known/security.txt`,
    '',
  ].join('\n');
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
