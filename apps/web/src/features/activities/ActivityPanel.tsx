'use client';

import { buttonVariants, Callout, Skeleton, Tabs } from '@montaro/ui';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';

import { Dashboard } from '@/features/activity-dashboard/Dashboard';
import { CollectionsTab } from '@/features/collections/CollectionsTab';
import { Achievements } from '@/features/peaks/Achievements';
import { Peaks } from '@/features/peaks/Peaks';
import { SavedTrailsTab } from '@/features/saved/SavedTrailsTab';
import { useSavedIds } from '@/features/saved-trails/hooks';
import { Link, usePathname, useRouter } from '@/i18n/navigation';

import { ActivitiesList } from './ActivitiesList';

export const PANEL_TABS = [
  'summary',
  'journal',
  'peaks',
  'achievements',
  'favorites',
  'collections',
] as const;
export type PanelTab = (typeof PANEL_TABS)[number];

function tabOf(value: string | null): PanelTab {
  return PANEL_TABS.find((tab) => tab === value) ?? 'summary';
}

/**
 * `/activities`: one place with everything the user did. The chosen tab lives in the URL
 * (`?tab=peaks`), so links and the back button keep it.
 */
export function ActivityPanel() {
  const t = useTranslations('activity-panel');
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { query, anonymous } = useSavedIds();
  const tab = tabOf(searchParams.get('tab'));

  // On a phone the bar of tabs scrolls sideways: the chosen tab, from a link or a click, is brought
  // into view. Only the bar moves, never the page.
  const tabsRef = useRef<HTMLDivElement>(null);
  const ready = !query.isPending && !query.isError;
  useEffect(() => {
    const active = tabsRef.current?.querySelector<HTMLElement>('[role=tab][data-state=active]');
    const bar = active?.parentElement;
    if (!active || !bar) return;
    const from = active.getBoundingClientRect();
    const frame = bar.getBoundingClientRect();
    bar.scrollLeft += from.left + from.width / 2 - (frame.left + frame.width / 2);
  }, [tab, ready]);

  const select = (next: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'summary') params.delete('tab');
    else params.set('tab', next);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  let body;
  if (query.isPending) {
    body = <Skeleton className="h-40" label={t('loading')} />;
  } else if (anonymous) {
    const next = tab === 'summary' ? '/activities' : `/activities?tab=${tab}`;
    body = (
      <div className="flex flex-col items-start gap-4">
        <p>{t('loginRequired')}</p>
        <Link href={`/login?next=${encodeURIComponent(next)}`} className={buttonVariants({ variant: 'primary' })}>
          {t('login')}
        </Link>
      </div>
    );
  } else if (query.isError) {
    body = <Callout variant="critical" title={t('loadFailed')} />;
  } else {
    body = (
      <Tabs
        label={t('tabsLabel')}
        value={tab}
        onValueChange={select}
        // Six tabs do not fit on a phone: the bar scrolls sideways, the page does not.
        className="min-w-0 [&>[role=tablist]]:[scrollbar-width:none] [&>[role=tablist]]:overflow-x-auto [&>[role=tablist]]:overflow-y-hidden [&_[role=tab]]:shrink-0 [&_[role=tab]]:whitespace-nowrap"
        items={[
          { value: 'summary', label: t('tabs.summary'), content: <Dashboard /> },
          { value: 'journal', label: t('tabs.journal'), content: <ActivitiesList /> },
          { value: 'peaks', label: t('tabs.peaks'), content: <Peaks /> },
          { value: 'achievements', label: t('tabs.achievements'), content: <Achievements /> },
          { value: 'favorites', label: t('tabs.favorites'), content: <SavedTrailsTab /> },
          { value: 'collections', label: t('tabs.collections'), content: <CollectionsTab /> },
        ]}
      />
    );
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 p-4 md:p-6">
      <h1 className="text-3xl font-bold">{t('title')}</h1>
      <p className="text-text-muted">{t('intro')}</p>
      <div ref={tabsRef} className="min-w-0">
        {body}
      </div>
    </div>
  );
}
