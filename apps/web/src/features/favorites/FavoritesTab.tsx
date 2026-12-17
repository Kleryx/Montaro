'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { CollectionsTab } from '@/features/collections/CollectionsTab';
import { SavedTrailsTab } from '@/features/saved/SavedTrailsTab';

import { FavoritePlacesList } from './FavoritePlacesList';

function Section({ id, title, intro, children }: {
  id: string;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-xl font-bold">
          {title}
        </h2>
        {intro ? <p className="text-sm text-text-muted">{intro}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Everything with a heart, in one place: trails, places and the named lists. */
export function FavoritesTab() {
  const t = useTranslations('saved');
  return (
    <div className="flex flex-col gap-8">
      <Section id="favorites-trails" title={t('sections.trails')}>
        <SavedTrailsTab />
      </Section>
      <Section id="favorites-places" title={t('sections.places')}>
        <FavoritePlacesList />
      </Section>
      <Section id="favorites-lists" title={t('sections.lists')} intro={t('sections.listsIntro')}>
        <CollectionsTab />
      </Section>
    </div>
  );
}
