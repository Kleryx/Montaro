'use client';

import { Button, Callout, EmptyState, Select } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { VerifiedGuideLinks } from '@/features/guide-applications/GuideLinks';
import { Link } from '@/i18n/navigation';

import { type GuideSummary, areasOf, fetchGuides, guidesKey } from './api';
import { GuidesDisclaimer } from './Disclaimer';
import { useLanguageNames } from './languages';
import { SalvamontFaq } from './SalvamontFaq';

function GuideRow({ guide }: { guide: GuideSummary }) {
  const t = useTranslations('guides');
  const languages = useLanguageNames();
  return (
    <li className="rounded-lg border border-border p-3">
      <Link
        href={`/guides/${guide.user_id}`}
        className="inline-flex min-h-11 items-center text-lg font-semibold underline"
      >
        {guide.display_name}
      </Link>
      <p className="text-sm text-text-muted">
        {t('row.areas', {
          areas: guide.areas.length ? guide.areas.map((a) => a.name).join(', ') : t('unknown'),
        })}
      </p>
      <p className="text-sm text-text-muted">
        {t('row.languages', { languages: languages(guide.languages) })}
      </p>
    </li>
  );
}

/** `/guides`: the public profiles of verified guides, filterable by area. */
export function GuidesList() {
  const t = useTranslations('guides');
  const [areaId, setAreaId] = useState<string | null>(null);

  // The unfiltered list gives the filter its options: every area some guide works in.
  const all = useQuery({
    queryKey: guidesKey(null),
    queryFn: ({ signal }) => fetchGuides(null, signal),
  });
  const filtered = useQuery({
    queryKey: guidesKey(areaId),
    queryFn: ({ signal }) => fetchGuides(areaId, signal),
    enabled: areaId !== null,
  });
  const query = areaId === null ? all : filtered;
  const areas = all.data ? areasOf(all.data.items) : [];

  return (
    <div className="mx-auto flex max-w-page flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">{t('list.title')}</h1>
      <p>{t('list.intro')}</p>
      <GuidesDisclaimer />
      <VerifiedGuideLinks />

      <Select
        label={t('list.area')}
        value={areaId ?? ''}
        onValueChange={(value) => setAreaId(value || null)}
        disabled={!all.data}
        options={[
          { value: '', label: t('list.allAreas') },
          ...areas.map((area) => ({ value: area.id, label: area.name })),
        ]}
      />

      <section aria-labelledby="guides-results" aria-busy={query.isFetching}>
        <h2 id="guides-results" className="sr-only">
          {t('list.results')}
        </h2>
        {query.isPending ? (
          <p role="status">{t('loading')}</p>
        ) : query.isError ? (
          <div className="flex flex-col gap-3">
            <Callout variant="critical" title={t('errors.list')} />
            <Button onClick={() => void query.refetch()}>{t('retry')}</Button>
          </div>
        ) : query.data.items.length === 0 ? (
          <EmptyState
            title={areaId === null ? t('list.empty') : t('list.emptyArea')}
            headingLevel={3}
            illustration="/illustrations/groups.svg"
          />
        ) : (
          <>
            <p role="status" className="text-sm text-text-muted">
              {t('list.count', { count: query.data.items.length })}
            </p>
            <ul className="flex flex-col gap-3">
              {query.data.items.map((guide) => (
                <GuideRow key={guide.user_id} guide={guide} />
              ))}
            </ul>
            {query.data.truncated ? (
              <p className="text-sm text-text-muted">{t('list.truncated')}</p>
            ) : null}
          </>
        )}
      </section>

      <SalvamontFaq />
    </div>
  );
}
