'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';

import { Link, usePathname } from '@/i18n/navigation';
import { LOCALE_COOKIE, type Locale, routing } from '@/i18n/routing';

const NATIVE_NAMES: Record<Locale, string> = { ro: 'Română', en: 'English' };

/** Links to the same page and query in the other languages; remembers the choice in NEXT_LOCALE. */
export function LanguageSwitcher() {
  const t = useTranslations('common');
  const locale = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = Object.fromEntries(searchParams.entries());
  return (
    <nav aria-label={t('language.label')}>
      <ul className="flex">
        {routing.locales
          .filter((other) => other !== locale)
          .map((other) => (
            <li key={other}>
              <Link
                href={{ pathname, query }}
                locale={other}
                lang={other}
                hrefLang={other}
                onClick={() => {
                  document.cookie = `${LOCALE_COOKIE}=${other}; path=/; max-age=31536000; samesite=lax`;
                }}
                className="flex min-h-11 items-center rounded-full px-3 hover:bg-surface-muted"
              >
                {NATIVE_NAMES[other]}
              </Link>
            </li>
          ))}
      </ul>
    </nav>
  );
}
