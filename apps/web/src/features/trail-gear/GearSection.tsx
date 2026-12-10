'use client';

import { Button, Callout, Checkbox, EmptyState, Input } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';

import {
  createListFromRecommendations,
  fetchRecommendations,
  listsKey,
  recommendationsKey,
} from '@/features/gear/client';
import { itemName, reasonText } from '@/features/gear/reasons';
import {
  CATEGORIES,
  type RecommendationCategory,
  type Recommendations,
} from '@/features/gear/schemas';
import type { TrailDetail } from '@/features/trail-page/api';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

const GROUP_ICONS: Record<RecommendationCategory, ReactNode> = {
  // an exclamation mark in a circle: take it on every such trip
  essential: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 16.5v.5" />
    </>
  ),
  // a check mark: worth taking
  recommended: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  // a plus: add it if you want
  optional: <path d="M12 5v14M5 12h14" />,
};

/** Decorative icon of a recommendation group; the heading text carries the meaning. */
function GroupIcon({ category }: { category: RecommendationCategory }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      {GROUP_ICONS[category]}
    </svg>
  );
}

/** Today in the browser's time zone, as `YYYY-MM-DD`. */
function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Slot of the trail page: explained gear recommendations and a packing list made from them. */
export function GearSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('gear');
  const [date, setDate] = useState('');
  const [withKids, setWithKids] = useState(false);
  const [withDog, setWithDog] = useState(false);

  // Set after mount so the server and the first client render agree.
  useEffect(() => setDate(today()), []);

  const params = { trailSlug: trail.slug, date, withKids, withDog };
  const query = useQuery({
    queryKey: recommendationsKey(params),
    queryFn: ({ signal }) => fetchRecommendations(params, signal),
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(date),
    retry: false,
  });

  return (
    <section aria-labelledby="gear-title" className="flex flex-col gap-4">
      <h2 id="gear-title" className="text-xl font-semibold">
        {t('section.title')}
      </h2>
      <p className="text-sm">{t('section.intro')}</p>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <Input
          label={t('section.date')}
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
        <Checkbox
          label={t('section.withKids')}
          checked={withKids}
          onCheckedChange={(value) => setWithKids(value === true)}
        />
        <Checkbox
          label={t('section.withDog')}
          checked={withDog}
          onCheckedChange={(value) => setWithDog(value === true)}
        />
      </div>
      {query.isPending ? (
        <p role="status">{t('section.loading')}</p>
      ) : query.isError ? (
        <div className="flex flex-col gap-2">
          <Callout
            variant="warning"
            title={
              query.error instanceof ApiError && query.error.status === 503
                ? t('section.errors.unavailable')
                : t('section.errors.load')
            }
          />
          <Button className="self-start" variant="secondary" onClick={() => void query.refetch()}>
            {t('section.retry')}
          </Button>
        </div>
      ) : (
        <Recommended data={query.data} />
      )}
      {query.isSuccess ? <CreateList trail={trail} date={date} /> : null}
    </section>
  );
}

function Recommended({ data }: { data: Recommendations }) {
  const t = useTranslations('gear');
  const format = useFormatter();
  const { inputs } = data;

  const hours =
    inputs.duration_s === null || inputs.duration_s === undefined
      ? null
      : format.number(Math.round((inputs.duration_s / 3600) * 10) / 10);
  const elevation =
    inputs.max_ele_m === null || inputs.max_ele_m === undefined
      ? null
      : format.number(Math.round(inputs.max_ele_m));
  const season =
    inputs.season && t.has(`seasons.${inputs.season}`) ? t(`seasons.${inputs.season}`) : null;

  return (
    <div className="flex flex-col gap-4">
      {inputs.forecast_available ? null : (
        <Callout variant="warning" title={t('section.noForecast')} />
      )}
      {data.items.length === 0 ? (
        <EmptyState title={t('section.empty')} headingLevel={3} illustration="/illustrations/gear.svg" />
      ) : null}
      {CATEGORIES.map((category) => {
        const items = data.items.filter((item) => item.category === category);
        if (items.length === 0) return null;
        const headingId = `gear-group-${category}`;
        return (
          <section key={category} aria-labelledby={headingId} className="flex flex-col gap-2">
            <h3 id={headingId} className="flex items-center gap-2 text-lg font-semibold">
              <GroupIcon category={category} />
              {t(`groups.${category}`)}
              <span className="text-sm font-normal text-text-muted">
                ({t('section.groupCount', { count: items.length })})
              </span>
            </h3>
            <ul className="flex flex-col gap-2">
              {items.map((item) => (
                <li
                  key={item.item_key}
                  className="rounded-md border border-border px-3 py-2"
                  data-item={item.item_key}
                >
                  <span className="font-medium">{itemName(t, item.item_key)}</span>
                  {item.reasons.length > 0 ? (
                    <>
                      {' — '}
                      <span>{item.reasons.map((reason) => reasonText(t, reason)).join('; ')}</span>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="text-sm text-text-muted">
        {t('section.calculatedFor', {
          season: season ?? t('unknown'),
          duration: hours === null ? t('unknown') : t('section.hoursValue', { hours }),
          elevation:
            elevation === null ? t('unknown') : t('section.metersValue', { meters: elevation }),
        })}{' '}
        {t('section.rulesVersion', { version: data.rules_version })}
      </p>
    </div>
  );
}

function CreateList({ trail, date }: { trail: TrailDetail; date: string }) {
  const t = useTranslations('gear');
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: () =>
      createListFromRecommendations({
        trail_slug: trail.slug,
        date,
        name: trail.name.slice(0, 80),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: listsKey }),
  });

  const error = create.error;
  const needsLogin = error instanceof ApiError && error.status === 401;

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button disabled={create.isPending} onClick={() => create.mutate()}>
          {create.isPending ? t('section.creating') : t('section.createList')}
        </Button>
      </div>
      {create.isSuccess ? (
        <p role="status" className="font-medium">
          {t('section.created', { name: create.data.name })}{' '}
          <Link href="/gear" className="underline">
            {t('section.openLists')}
          </Link>
        </p>
      ) : null}
      {needsLogin ? (
        <p role="alert">
          {t('section.loginRequired')}{' '}
          <Link
            href={`/login?next=${encodeURIComponent(`/trails/${trail.slug}`)}`}
            className="underline"
          >
            {t('section.login')}
          </Link>
        </p>
      ) : error ? (
        <p role="alert" className="font-medium text-critical-text">
          {error instanceof ApiError && error.code === 'limit_reached'
            ? t('section.errors.limit')
            : t('section.errors.create')}
        </p>
      ) : null}
    </div>
  );
}
