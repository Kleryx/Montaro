'use client';

import type { ThemePreference } from '@montaro/tokens';
import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';

import { ExploreActions } from './ExploreActions';
import { HeaderActions } from './HeaderActions';
import { isActive, NAV_ITEMS } from './nav-items';

export function AppHeader({ theme }: { theme: ThemePreference }) {
  const t = useTranslations('common');
  const pathname = usePathname();
  // Explore is a full-screen map: no header bar, only the actions floating on an opaque panel.
  if (pathname === '/') return <ExploreActions theme={theme} />;
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface text-text">
      <a
        href="#continut"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-brand focus:px-3 focus:py-2 focus:text-on-brand"
      >
        {t('app.skipToContent')}
      </a>
      <div className="mx-auto flex max-w-5xl items-center gap-6 px-4">
        <Link href="/" className="flex min-h-11 items-center text-xl font-bold tracking-[-0.02em]">
          {t('app.name')}
        </Link>
        <nav aria-label={t('nav.main')} className="hidden flex-1 md:block">
          <ul className="flex gap-1">
            {NAV_ITEMS.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  aria-current={isActive(pathname, item.href) ? 'page' : undefined}
                  className="flex min-h-11 items-center rounded-control px-3 hover:bg-surface-muted aria-[current=page]:bg-brand aria-[current=page]:font-semibold aria-[current=page]:text-on-brand"
                >
                  {t(`nav.${item.key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto">
          <HeaderActions theme={theme} />
        </div>
      </div>
    </header>
  );
}
