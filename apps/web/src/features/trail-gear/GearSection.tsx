'use client';

import { Button, Callout, Checkbox, EmptyState, Input, Select } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { listsKey } from '@/features/gear/client';
import { itemName, reasonText } from '@/features/gear/reasons';

import { GearIcon } from './GearIcons';
import { CATEGORIES, type RecommendationCategory } from '@/features/gear/schemas';
import { fetchPace } from '@/features/planner-stats/PersonalPace';
import type { TrailDetail } from '@/features/trail-page/api';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';

import { createTourList, fetchTourRecommendations, type TourParams, tourKey } from './client';
import {
  KIDS_AGES,
  type KidsAge,
  type Pace,
  SOURCE_KEYS,
  type TourRecommendations,
} from './schemas';

const DEFAULT_DEPARTURE = '08:00';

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
  const [departure, setDeparture] = useState(DEFAULT_DEPARTURE);
  const [pace, setPace] = useState<Pace>('normal');
  const [withKids, setWithKids] = useState(false);
  const [kidsAge, setKidsAge] = useState<KidsAge | ''>('');
  const [withDog, setWithDog] = useState(false);
  const { status } = useSession();
  // "My pace" is offered only when the user has enough activities of this type.
  const personal = useQuery({
    queryKey: ['me', 'pace', trail.activity],
    queryFn: ({ signal }) => fetchPace(trail.activity, signal),
    enabled: status === 'authenticated',
    retry: false,
  });
  const hasPersonalPace = personal.isSuccess && personal.data.factor !== null;
  const activePace: Pace = pace === 'personal' && !hasPersonalPace ? 'normal' : pace;

  // Set after mount so the server and the first client render agree.
  useEffect(() => setDate(today()), []);

  const validDeparture = /^([01]\d|2[0-3]):[0-5]\d$/.test(departure);
  const params: TourParams = {
    trailSlug: trail.slug,
    date,
    departure: validDeparture ? departure : DEFAULT_DEPARTURE,
    pace: activePace,
    withKids,
    kidsAge: kidsAge === '' ? null : kidsAge,
    withDog,
  };
  const query = useQuery({
    queryKey: tourKey(params),
    queryFn: ({ signal }) => fetchTourRecommendations(params, signal),
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(date),
    retry: false,
  });
  const paceOptions: Pace[] = hasPersonalPace
    ? ['slow', 'normal', 'fast', 'personal']
    : ['slow', 'normal', 'fast'];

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
        <Input
          label={t('section.departure')}
          type="time"
          value={departure}
          onChange={(event) => setDeparture(event.target.value)}
          error={validDeparture ? undefined : t('section.errors.departure')}
        />
        <Select
          label={t('section.pace')}
          value={activePace}
          onValueChange={(value) => setPace(value as Pace)}
          options={paceOptions.map((value) => ({ value, label: t(`pace.${value}`) }))}
        />
      </div>
      {/* Kids and dog options share their own row below the other fields; they stack on phones. */}
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <Checkbox
          label={t('section.withKids')}
          checked={withKids}
          onCheckedChange={(value) => setWithKids(value === true)}
        />
        {withKids ? (
          <Select
            label={t('section.kidsAge')}
            value={kidsAge}
            onValueChange={(value) => setKidsAge(value as KidsAge | '')}
            options={[
              { value: '', label: t('section.kidsAgeUnknown') },
              ...KIDS_AGES.map((value) => ({ value, label: t(`kidsAges.${value}`) })),
            ]}
          />
        ) : null}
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
      {query.isSuccess ? <CreateList trail={trail} params={params} /> : null}
    </section>
  );
}

/**
 * The reasons for an item, behind a small ⓘ: shown on hover and focus, kept open by a click (for
 * touch screens), closed by Escape or a click elsewhere.
 */
function ItemInfo({ label, children }: { label: string; children: ReactNode }) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();
  const open = pinned || hovered;

  useEffect(() => {
    if (!pinned) return;
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setPinned(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [pinned]);

  return (
    <span
      ref={ref}
      className="relative"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setPinned(false);
          setHovered(false);
        }
      }}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setPinned((value) => !value)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        className="inline-flex size-8 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
      </button>
      {open ? (
        <span
          id={id}
          role="tooltip"
          className="absolute right-0 bottom-full z-30 mb-2 flex w-72 max-w-[80vw] flex-col gap-1 rounded-md border border-border bg-surface p-3 text-sm shadow-lg"
        >
          {children}
        </span>
      ) : null}
    </span>
  );
}

function Recommended({ data }: { data: TourRecommendations }) {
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
      <Summary data={data} />
      {inputs.forecast_available ? null : (
        <Callout variant="warning" title={t('section.noForecast')} />
      )}
      {data.items.length === 0 ? (
        <EmptyState
          title={t('section.empty')}
          headingLevel={3}
          illustration="/illustrations/gear.svg"
        />
      ) : null}
      {/* Essential and recommended side by side on wide screens, optional below them. */}
      <div className="grid gap-4 md:grid-cols-2">
        {CATEGORIES.map((category) => {
          const items = data.items.filter((item) => item.category === category);
          if (items.length === 0) return null;
          const headingId = `gear-group-${category}`;
          return (
            <section
              key={category}
              aria-labelledby={headingId}
              className={`flex flex-col gap-2 rounded-card border border-border p-3 ${category === 'optional' ? 'md:col-span-2' : ''}`}
            >
              <h3 id={headingId} className="flex items-center gap-2 text-base font-semibold">
                <GroupIcon category={category} />
                {t(`groups.${category}`)}
                <span className="text-sm font-normal text-text-muted">
                  ({t('section.groupCount', { count: items.length })})
                </span>
              </h3>
              <ul
                className={`m-0 grid list-none gap-1 p-0 ${category === 'optional' ? 'grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]' : ''}`}
              >
                {items.map((item) => (
                  <li
                    key={item.item_key}
                    data-item={item.item_key}
                    className="flex min-h-11 items-center gap-2 rounded-md px-2 hover:bg-surface-muted"
                  >
                    <span className="text-text-muted">
                      <GearIcon itemKey={item.item_key} />
                    </span>
                    <span className="min-w-0 flex-1 font-medium">{itemName(t, item.item_key)}</span>
                    {item.reasons.length > 0 ? (
                      <ItemInfo label={t('section.why', { item: itemName(t, item.item_key) })}>
                        <span>
                          {item.reasons.map((reason) => reasonText(t, reason)).join('; ')}
                        </span>
                        <SourceLinks reasons={item.reasons} />
                      </ItemInfo>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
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

/** Links to the hazards and reports an item comes from: the page sections that list them. */
function SourceLinks({ reasons }: { reasons: TourRecommendations['items'][number]['reasons'] }) {
  const t = useTranslations('gear');
  const kinds = new Set(reasons.flatMap((reason) => reason.refs.map((ref) => ref.kind)));
  if (kinds.size === 0) return null;
  return (
    <>
      {[...kinds].map((kind) => (
        <span key={kind}>
          {' '}
          <a
            href={kind === 'hazard' ? '#trail-hazards-title' : '#trail-reports'}
            className="underline"
          >
            {t('section.sourceLink')}:{' '}
            {kind === 'hazard' ? t('section.sourceHazard') : t('section.sourceReport')}
          </a>
        </span>
      ))}
    </>
  );
}

/** What was taken into account; what is missing shows as "unknown". */
function Summary({ data }: { data: TourRecommendations }) {
  const t = useTranslations('gear');
  const { inputs } = data;
  const unknown = t('unknown');
  const parts = [
    t('section.summary.arrival', { value: inputs.estimated_arrival ?? unknown }),
    t('section.summary.sunset', { value: inputs.sunset ?? unknown }),
  ];
  const { hazards, reports, warnings } = inputs.sources;
  if (reports?.available) parts.push(t('section.summary.reports', { count: reports.count ?? 0 }));
  if (hazards?.available && (hazards.count ?? 0) > 0) {
    parts.push(t('section.summary.hazards', { count: hazards.count ?? 0 }));
  }
  if (warnings?.available && (warnings.count ?? 0) > 0) {
    parts.push(t('section.summary.warnings', { count: warnings.count ?? 0 }));
  }
  if (data.items.some((item) => item.reasons.some((reason) => reason.code === 'bears_reported'))) {
    parts.push(t('section.summary.bears'));
  }
  const missing = SOURCE_KEYS.filter((key) => !inputs.sources[key]?.available).map((key) =>
    t(`section.sources.${key}`),
  );
  if (missing.length > 0) {
    parts.push(t('section.summary.unknownSources', { sources: missing.join(', ') }));
  }
  return (
    <p className="text-sm" data-testid="gear-summary">
      {parts.join(' · ')}
    </p>
  );
}

function CreateList({ trail, params }: { trail: TrailDetail; params: TourParams }) {
  const t = useTranslations('gear');
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: () => createTourList(params, trail.name.slice(0, 80)),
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
