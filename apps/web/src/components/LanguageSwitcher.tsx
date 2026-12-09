'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';

import { Link, usePathname } from '@/i18n/navigation';
import { LOCALE_COOKIE, type Locale, routing } from '@/i18n/routing';

const NATIVE_NAMES: Record<Locale, string> = { ro: 'Română', en: 'English' };
const SHORT_NAMES: Record<Locale, string> = { ro: 'RO', en: 'EN' };

const itemClass =
  'flex min-h-11 min-w-11 items-center justify-center rounded-control px-2 text-sm tracking-wide';

/** Short RO / EN switch: the current language is highlighted, the other links to the same page and query; remembers the choice in NEXT_LOCALE. */
export function LanguageSwitcher() {
  const t = useTranslations('common');
  const locale = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = Object.fromEntries(searchParams.entries());
  return (
    <nav aria-label={t('language.label')}>
      <ul className="flex items-center">
        {routing.locales.map((other) => (
          <li key={other}>
            {other === locale ? (
              <span
                lang={other}
                aria-label={NATIVE_NAMES[other]}
                aria-current="true"
                className={`${itemClass} bg-surface-muted font-bold underline decoration-2 underline-offset-4`}
              >
                {SHORT_NAMES[other]}
              </span>
            ) : (
              <Link
                href={{ pathname, query }}
                locale={other}
                lang={other}
                hrefLang={other}
                aria-label={NATIVE_NAMES[other]}
                onClick={() => {
                  document.cookie = `${LOCALE_COOKIE}=${other}; path=/; max-age=31536000; samesite=lax`;
                }}
                className={`${itemClass} font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current`}
              >
                {SHORT_NAMES[other]}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
