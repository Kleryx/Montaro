'use client';

import { Button, Callout } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { fetchPlace, placeKey } from '@/features/places/client';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { cardinal, fetchVisiblePeaks, isObserverCategory, visiblePeaksKey } from './api';
import { PeakCompass } from './PeakCompass';
import { PeakProfile } from './PeakProfile';

/**
 * Slot of the place page: the named peaks that the terrain model says are visible from a peak or
 * a viewpoint. Other places show nothing. The place itself is read from the page's query cache.
 */
export function VisiblePeaksSection({ placeId }: { placeId: string }) {
  const place = useQuery({
    queryKey: placeKey(placeId),
    queryFn: ({ signal }) => fetchPlace(placeId, signal),
    retry: false,
    staleTime: Infinity,
  });
  if (!place.data || !isObserverCategory(place.data.category)) return null;
  return <VisiblePeaks placeId={placeId} placeEle={place.data.ele_m} />;
}

function VisiblePeaks({ placeId, placeEle }: { placeId: string; placeEle: number | null }) {
  const t = useTranslations('visible-peaks');
  const format = useFormatter();
  const [hoverId, setHoverId] = useState<string | null>(null);
  // A click keeps a peak selected after the pointer leaves; a second click lets it go.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const activeId = hoverId ?? pickedId;
  const pick = (id: string) => {
    setHoverFrom('chart');
    setPickedId((current) => (current === id ? null : id));
  };
  // The list scrolls to the peak only when it was picked on the drawings, not in the list itself.
  const [hoverFrom, setHoverFrom] = useState<'list' | 'chart'>('list');
  const query = useQuery({
    queryKey: visiblePeaksKey(placeId),
    queryFn: ({ signal }) => fetchVisiblePeaks(placeId, signal),
    retry: false,
  });

  if (query.isError && query.error instanceof ApiError && query.error.status === 422) return null;

  let body;
  if (query.isPending) {
    body = <p role="status">{t('loading')}</p>;
  } else if (query.isError) {
    const unavailable = query.error instanceof ApiError && query.error.status === 503;
    body = (
      <div className="flex flex-col gap-2">
        <Callout
          variant="warning"
          title={unavailable ? t('errors.unavailable') : t('errors.load')}
        />
        <Button className="self-start" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  } else if (query.data.items.length === 0) {
    body = <p>{t('empty')}</p>;
  } else {
    const peaks = query.data.items;
    body = (
      <div className="flex flex-col gap-6">
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,640px)_minmax(0,1fr)]">
          <PeakCompass
            peaks={peaks}
            activeId={activeId}
            onActive={(id) => {
              setHoverFrom('chart');
              setHoverId(id);
            }}
            onPick={pick}
          />
          <ol
            aria-label={t('listLabel')}
            className="flex flex-col gap-1 lg:max-h-[640px] lg:overflow-y-auto lg:pr-1"
            onMouseLeave={() => setHoverId(null)}
          >
            {peaks.map((peak, index) => (
              <li
                key={peak.poi_id}
                ref={(node) => {
                  if (node && peak.poi_id === activeId && hoverFrom === 'chart') {
                    node.scrollIntoView({ block: 'nearest' });
                  }
                }}
                onMouseEnter={() => {
                  setHoverFrom('list');
                  setHoverId(peak.poi_id);
                }}
                onClick={() => {
                  setHoverFrom('list');
                  setPickedId((current) => (current === peak.poi_id ? null : peak.poi_id));
                }}
                className={`grid cursor-pointer grid-cols-[22px_minmax(0,1fr)_auto_auto] items-center gap-x-3 rounded-md border px-3 py-1.5 text-sm transition-colors ${
                  peak.poi_id === activeId ? 'border-text bg-surface-muted' : 'border-border'
                }`}
              >
                <DirectionArrow bearing={peak.bearing_deg} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">
                    <span
                      aria-hidden="true"
                      className="mr-1.5 font-semibold tabular-nums text-text-muted"
                    >
                      {index + 1}.
                    </span>
                    <span className="font-medium">{peak.name}</span>
                  </span>
                  <span className="text-xs tabular-nums text-text-muted">
                    {t('distance', {
                      value: format.number(peak.distance_m / 1000, {
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1,
                      }),
                    })}
                    {', '}
                    {t('direction', {
                      cardinal: t(`cardinal.${cardinal(peak.bearing_deg)}`),
                      degrees: format.number(Math.round(peak.bearing_deg)),
                    })}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">
                  {t('elevation', { value: format.number(Math.round(peak.ele_m)) })}
                </span>
                <Link
                  href={`/places/${peak.poi_id}`}
                  aria-label={t('open', { name: peak.name })}
                  title={t('open', { name: peak.name })}
                  onClick={(event) => event.stopPropagation()}
                  className="flex size-8 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-[var(--mt-chrome)] hover:text-[var(--mt-chrome-accent)] focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    className="size-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M6 3h7v7M13 3 4 12" />
                  </svg>
                </Link>
              </li>
            ))}
          </ol>
        </div>
        <PeakProfile
          peaks={peaks}
          // The terrain model is 30 m wide and flattens summits (Negoiu: 2,510 m instead of
          // 2,535 m). The other peaks show their mapped altitude, so the place shows its own too.
          observerEle={placeEle ?? query.data.observer.ele_m}
          activeId={activeId}
          onActive={(id) => {
            setHoverFrom('chart');
            setHoverId(id);
          }}
          onPick={pick}
        />
      </div>
    );
  }

  return (
    <section aria-labelledby="visible-peaks-title" className="flex flex-col gap-3">
      <h2 id="visible-peaks-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="text-sm">{t('notice')}</p>
      {body}
      <p className="text-xs text-text-muted">{t('attribution')}</p>
    </section>
  );
}

/** A small arrow pointing where the peak is (north up), like the compass. */
function DirectionArrow({ bearing }: { bearing: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 22 22" className="size-[22px]">
      {/* Lime on the dark bar colour in both themes; with `brand` it was lime on lime in dark (#1317). */}
      <circle cx={11} cy={11} r={10} fill="var(--mt-chrome)" />
      <g transform={`rotate(${bearing} 11 11)`}>
        <path d="M11 3.5 L15 13 L11 11 L7 13 Z" fill="var(--mt-chrome-accent)" />
      </g>
    </svg>
  );
}
