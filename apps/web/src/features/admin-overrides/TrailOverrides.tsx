'use client';

import { Button, Callout, Input, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { getTrail, listOverrides, overridesKey, searchTrails, trailKey } from './client';
import { errorKey } from './display';
import { FieldEditor } from './FieldEditor';
import { OVERRIDE_FIELDS, type TrailHit, trailValue } from './schemas';

const MIN_QUERY = 2;

function useDebounced(value: string, delay = 300): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Search box for trails (`types=trail`); picking a hit opens its corrections. */
function TrailSearch({ onPick }: { onPick: (hit: { slug: string; name: string }) => void }) {
  const t = useTranslations('admin-overrides');
  const [text, setText] = useState('');
  const query = useDebounced(text.trim());
  const enabled = query.length >= MIN_QUERY;
  const hits = useQuery({
    queryKey: ['admin', 'overrides', 'search', query],
    queryFn: ({ signal }) => searchTrails(query, signal),
    enabled,
  });
  const usable = (hits.data?.items ?? []).filter(
    (hit): hit is TrailHit & { slug: string } => hit.type === 'trail' && !!hit.slug,
  );

  return (
    <div className="space-y-2">
      <Input
        type="search"
        label={t('search.label')}
        hint={t('search.hint', { min: MIN_QUERY })}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div aria-live="polite">
        {enabled && hits.isError ? (
          <p role="alert" className="font-semibold text-critical-text">
            {t('search.error')}
          </p>
        ) : null}
        {enabled && hits.isSuccess && usable.length === 0 ? (
          <p className="text-text-muted">{t('search.noResults')}</p>
        ) : null}
        {usable.length > 0 ? (
          <ul className="space-y-1" aria-label={t('search.results')}>
            {usable.map((hit) => (
              <li key={hit.id}>
                <Button
                  variant="secondary"
                  type="button"
                  className="h-auto min-h-11 w-full justify-start py-2 text-left"
                  onClick={() => {
                    onPick({ slug: hit.slug, name: hit.name });
                    setText('');
                  }}
                >
                  <span>
                    {hit.name}
                    {hit.subtitle ? (
                      <span className="block text-sm font-normal text-text-muted">
                        {hit.subtitle}
                      </span>
                    ) : null}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

/** Today's values and the corrections of one trail, each field with its own form. */
function TrailPanel({ slug, name }: { slug: string; name: string }) {
  const t = useTranslations('admin-overrides');
  const trail = useQuery({
    queryKey: trailKey(slug),
    queryFn: ({ signal }) => getTrail(slug, signal),
  });
  const overrides = useQuery({
    queryKey: overridesKey(slug),
    queryFn: ({ signal }) => listOverrides(slug, signal),
  });

  if (trail.isPending || overrides.isPending) {
    return <Skeleton className="h-40" label={t('loading')} />;
  }
  if (overrides.isError) {
    return (
      <Callout variant="critical" title={t('panel.loadFailed')}>
        <p>{t(`errors.${errorKey(overrides.error)}`)}</p>
        <Button variant="secondary" onClick={() => void overrides.refetch()}>
          {t('retry')}
        </Button>
      </Callout>
    );
  }

  const byField = new Map(overrides.data.items.map((item) => [item.field, item]));
  return (
    <section aria-labelledby={`trail-${slug}`}>
      <h2 id={`trail-${slug}`} className="text-xl font-semibold">
        {trail.data?.name ?? name}
      </h2>
      {trail.isError ? (
        <div className="mt-2">
          <Callout variant="warning" title={t('panel.trailFailed')}>
            {t('panel.trailFailedBody')}
          </Callout>
        </div>
      ) : null}
      <ul className="mt-4 space-y-4">
        {OVERRIDE_FIELDS.map((field) => (
          <FieldEditor
            // Remount when the stored correction changes so the form starts from it.
            key={`${field}:${byField.get(field)?.id ?? 'none'}:${String(byField.get(field)?.value ?? '')}`}
            slug={slug}
            field={field}
            current={trail.data ? trailValue(trail.data, field) : undefined}
            override={byField.get(field)}
          />
        ))}
      </ul>
    </section>
  );
}

export function TrailOverrides() {
  const t = useTranslations('admin-overrides');
  const [picked, setPicked] = useState<{ slug: string; name: string } | null>(null);
  return (
    <div className="space-y-6">
      <TrailSearch onPick={setPicked} />
      {picked ? (
        <TrailPanel key={picked.slug} slug={picked.slug} name={picked.name} />
      ) : (
        <p className="text-text-muted">{t('search.pickFirst')}</p>
      )}
    </div>
  );
}
