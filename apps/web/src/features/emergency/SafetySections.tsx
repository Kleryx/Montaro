'use client';

import { InfoIcon, WarningIcon } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link } from '@/i18n/navigation';

const iconProps = {
  width: 28,
  height: 28,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

const SECTIONS: {
  id: 'alerts' | 'tripPlans' | 'guides' | 'learn' | 'avalanche';
  href: '/safety/alerts' | '/safety/trip-plans' | '/guides' | '/learn';
  icon: ReactNode;
}[] = [
  { id: 'alerts', href: '/safety/alerts', icon: <WarningIcon /> },
  {
    id: 'tripPlans',
    href: '/safety/trip-plans',
    icon: (
      <svg {...iconProps}>
        <rect x="5" y="4" width="14" height="17" rx="2" />
        <path d="M9 4V3h6v1M9 11h6M9 15h4" />
      </svg>
    ),
  },
  {
    id: 'guides',
    href: '/guides',
    icon: (
      <svg {...iconProps}>
        <circle cx="12" cy="7" r="3" />
        <path d="M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2" />
      </svg>
    ),
  },
  {
    id: 'learn',
    href: '/learn',
    icon: (
      <svg {...iconProps}>
        <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" />
        <path d="M4 21V5M9 8h6" />
      </svg>
    ),
  },
  {
    id: 'avalanche',
    href: '/safety/alerts',
    icon: (
      <svg {...iconProps}>
        <path d="m3 20 6-11 4 6 2-3 6 8z" />
      </svg>
    ),
  },
];

/** The safety sections as cards: icon, name and a short description; each card is one link. */
export function SafetySections() {
  const t = useTranslations('emergency');
  return (
    <nav aria-label={t('links.nav')}>
      <ul className="grid gap-3 sm:grid-cols-2">
        {SECTIONS.map((section) => (
          <li key={section.id}>
            <Link
              href={section.href}
              className="mt-press flex min-h-11 h-full items-start gap-3 rounded-card border border-border bg-surface p-4 text-text shadow-card hover:bg-surface-muted motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span className="mt-0.5 shrink-0 text-brand">{section.icon}</span>
              <span className="flex flex-col gap-1">
                <span className="text-lg font-semibold">{t(`sections.${section.id}.title`)}</span>
                <span className="text-sm text-text-muted">{t(`sections.${section.id}.text`)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-start gap-2 text-sm text-text-muted">
        <span className="shrink-0">
          <InfoIcon />
        </span>
        <span>{t('sections.disclaimer')}</span>
      </p>
    </nav>
  );
}
