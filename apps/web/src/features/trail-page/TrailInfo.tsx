'use client';

import { ClockIcon, DatabaseIcon, FlagIcon, PinIcon } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { TrailDetail } from './api';

export const DESCRIPTION_LIMIT = 600;

/** The OpenStreetMap description as plain text: the first 600 characters, then "More". */
export function TrailDescription({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const [expanded, setExpanded] = useState(false);
  const text = trail.description?.trim();
  if (!text) return null;
  const long = text.length > DESCRIPTION_LIMIT;
  const shown = long && !expanded ? `${text.slice(0, DESCRIPTION_LIMIT).trimEnd()}…` : text;
  return (
    <section aria-labelledby="trail-description-title" className="flex flex-col gap-2">
      <h2 id="trail-description-title" className="text-xl font-semibold">
        {t('description.title')}
      </h2>
      <p className="whitespace-pre-line">{shown}</p>
      {long && !expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="inline-flex min-h-11 min-w-11 items-center self-start underline"
        >
          {t('description.more')}
        </button>
      ) : null}
    </section>
  );
}

/** Where the data comes from, with the attribution that the licences require. */
export function TrailSource({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const format = useFormatter();
  const date = (value: string | null) => {
    const parsed = value ? new Date(value) : null;
    return parsed && !Number.isNaN(parsed.getTime())
      ? format.dateTime(parsed, { dateStyle: 'long', timeZone: 'UTC' })
      : t('unknown');
  };
  const osmUrl = trail.source.osm_url;
  return (
    <section aria-labelledby="trail-source-title" className="flex flex-col gap-2">
      <h2 id="trail-source-title" className="text-xl font-semibold">
        {t('source.title')}
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="flex items-center gap-1.5 text-text-muted">
          <PinIcon size={16} />
          {t('source.osmObject')}
        </dt>
        <dd>
          {trail.source.osm_type} {trail.source.osm_id}
        </dd>
        <dt className="flex items-center gap-1.5 text-text-muted">
          <ClockIcon size={16} />
          {t('source.osmTimestamp')}
        </dt>
        <dd>{date(trail.source.osm_timestamp)}</dd>
        <dt className="flex items-center gap-1.5 text-text-muted">
          <DatabaseIcon size={16} />
          {t('source.importedAt')}
        </dt>
        <dd>{date(trail.source.imported_at)}</dd>
        {trail.operator ? (
          <>
            <dt className="flex items-center gap-1.5 text-text-muted">
          <FlagIcon size={16} />
          {t('source.operator')}
        </dt>
            <dd>{trail.operator}</dd>
          </>
        ) : null}
      </dl>
      <a
        href={osmUrl}
        rel="noopener noreferrer"
        target="_blank"
        className="inline-flex min-h-11 items-center self-start underline"
      >
        {t('source.viewOnOsm')}
      </a>
      <ul
        className="flex flex-col gap-1 text-sm text-text-muted"
        aria-label={t('source.attribution')}
      >
        {trail.attribution.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}
