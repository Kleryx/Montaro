import { useTranslations } from 'next-intl';

import { TERMS_VERSION } from '@/features/legal/version';
import { Link } from '@/i18n/navigation';

const LINKS = [
  { href: '/legal/terms', key: 'terms' },
  { href: '/legal/privacy', key: 'privacy' },
  { href: '/legal/cookies', key: 'cookies' },
] as const;

export function Footer() {
  const t = useTranslations('legal');
  return (
    <footer className="border-t border-border bg-surface pb-24 text-sm text-text md:pb-6">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-4 py-4">
        <nav aria-label={t('footer.nav')}>
          <ul className="flex flex-wrap gap-x-2">
            {LINKS.map((link) => (
              <li key={link.key}>
                <Link href={link.href} className="flex min-h-11 items-center px-1 underline">
                  {t(`footer.${link.key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <p>
          <a
            href="https://www.openstreetmap.org/copyright"
            className="underline"
            target="_blank"
            rel="noreferrer noopener"
          >
            © OpenStreetMap contributors
          </a>
        </p>
        <p className="text-text-muted">{t('footer.termsVersion', { version: TERMS_VERSION })}</p>
      </div>
    </footer>
  );
}
