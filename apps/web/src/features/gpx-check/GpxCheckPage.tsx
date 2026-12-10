'use client';

import { Callout } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { type ChangeEvent, type DragEvent, useMemo, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { parseGpx, type ParseResult } from '@/features/planner-gpx/api';
import { importErrorKey } from '@/features/planner-gpx/PlannerGpx';

import { GpxCheckMap } from './GpxCheckMap';
import { allCoordinates, lineStats, type LineStats, romaniaCoverage, usage } from './stats';

type Checked = { fileName: string; result: ParseResult };

const WARNING_KEYS = {
  line_too_short: 'lineTooShort',
  elevation_incomplete: 'elevationIncomplete',
  track_simplified: 'trackSimplified',
} as const;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-text-muted">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function LineCard({ line }: { line: LineStats }) {
  const t = useTranslations('gpx-check');
  const format = useFormatter();
  const unknown = t('unknown');
  const metres = (value: number | null) =>
    value === null ? unknown : `${format.number(value)} m`;
  const name =
    line.name ?? (line.kind === 'track' ? t('line.unnamedTrack', { n: line.n }) : t('line.unnamedRoute', { n: line.n }));
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-semibold">{name}</h3>
        <span className="shrink-0 text-sm text-text-muted">{t(`line.kind.${line.kind}`)}</span>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          label={t('line.length')}
          value={`${format.number(line.lengthM / 1000, { maximumFractionDigits: 1 })} km`}
        />
        <Stat label={t('line.ascent')} value={metres(line.ascentM)} />
        <Stat label={t('line.descent')} value={metres(line.descentM)} />
        <Stat
          label={t('line.elevation')}
          value={
            line.minEleM === null || line.maxEleM === null
              ? unknown
              : `${format.number(line.minEleM)}–${format.number(line.maxEleM)} m`
          }
        />
      </dl>
      <p className="text-sm text-text-muted">{t('line.points', { count: line.points })}</p>
    </li>
  );
}

function Report({ checked }: { checked: Checked }) {
  const t = useTranslations('gpx-check');
  const format = useFormatter();
  const { result } = checked;
  const lines = useMemo(
    () => [
      ...result.tracks.map((line, i) => lineStats(line, 'track', i + 1)),
      ...result.routes.map((line, i) => lineStats(line, 'route', i + 1)),
    ],
    [result],
  );
  const coverage = useMemo(() => romaniaCoverage(allCoordinates(result)), [result]);
  const use = usage(result);

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="gpx-check-summary" className="flex flex-col gap-3">
        <h2 id="gpx-check-summary" className="text-xl font-semibold">
          {t('summary.title', { file: checked.fileName })}
        </h2>
        <dl className="grid grid-cols-3 gap-3 rounded-lg border border-border bg-surface p-4">
          <Stat label={t('summary.tracks')} value={format.number(result.tracks.length)} />
          <Stat label={t('summary.routes')} value={format.number(result.routes.length)} />
          <Stat label={t('summary.waypoints')} value={format.number(result.waypoints.length)} />
        </dl>
        <Callout variant={use === 'pointsOnly' ? 'warning' : 'success'} title={t(`usage.${use}.title`)}>
          <p>{t(`usage.${use}.body`)}</p>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {use === 'activity' ? (
              <Link href="/activities" className="underline">
                {t('usage.toActivities')}
              </Link>
            ) : null}
            {use !== 'pointsOnly' ? (
              <Link href="/plan" className="underline">
                {t('usage.toPlanner')}
              </Link>
            ) : null}
          </p>
        </Callout>
        {coverage !== 'inside' ? (
          <Callout variant="warning">{t(`coverage.${coverage}`)}</Callout>
        ) : null}
        {result.warnings.map((warning, index) => {
          const key = WARNING_KEYS[warning.code as keyof typeof WARNING_KEYS];
          const details = warning.details as Record<string, string | number | null>;
          return (
            <Callout key={index} variant="info">
              {key
                ? t(`warnings.${key}`, {
                    name: String(details.name ?? '—'),
                    from: Number(details.from_points ?? 0),
                    to: Number(details.to_points ?? 0),
                  })
                : t('warnings.other', { code: warning.code })}
            </Callout>
          );
        })}
      </section>

      <GpxCheckMap result={result} />

      {lines.length > 0 ? (
        <section aria-labelledby="gpx-check-lines" className="flex flex-col gap-3">
          <h2 id="gpx-check-lines" className="text-xl font-semibold">
            {t('line.title')}
          </h2>
          <ul className="flex flex-col gap-3">
            {lines.map((line) => (
              <LineCard key={`${line.kind}-${line.n}`} line={line} />
            ))}
          </ul>
        </section>
      ) : null}

      {result.waypoints.length > 0 ? (
        <section aria-labelledby="gpx-check-points" className="flex flex-col gap-3">
          <h2 id="gpx-check-points" className="text-xl font-semibold">
            {t('points.title')}
          </h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {result.waypoints.map((point, index) => (
              <li key={index} className="flex flex-wrap items-baseline justify-between gap-2 p-3">
                <span className="font-medium">{point.name ?? t('points.unnamed', { n: index + 1 })}</span>
                <span className="text-sm tabular-nums text-text-muted">
                  {format.number(point.lat, { maximumFractionDigits: 5 })},{' '}
                  {format.number(point.lon, { maximumFractionDigits: 5 })}
                  {' · '}
                  {point.ele_m === null
                    ? t('points.noElevation')
                    : `${format.number(Math.round(point.ele_m))} m`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** Upload a GPX and see what it holds: lines, points, numbers and problems. Nothing is saved. */
export function GpxCheckPage() {
  const t = useTranslations('gpx-check');
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [dragging, setDragging] = useState(false);

  async function check(file: File) {
    setParsing(true);
    setError(null);
    setChecked(null);
    try {
      const result = await parseGpx(file);
      setChecked({ fileName: file.name, result });
    } catch (err) {
      setError(importErrorKey(err));
    } finally {
      setParsing(false);
    }
  }

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void check(file);
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) void check(file);
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 p-4">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold md:text-3xl">{t('title')}</h1>
        <p className="text-text-muted">{t('description')}</p>
      </header>

      <label
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-8 text-center transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand ${
          dragging ? 'border-brand bg-[#E6F9DD] in-data-[theme=dark]:bg-[#22381D]' : 'border-border bg-surface hover:border-brand'
        }`}
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-8 text-text-muted"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 16V4m0 0-4 4m4-4 4 4" />
          <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
        </svg>
        <span className="font-semibold">{parsing ? t('upload.parsing') : t('upload.choose')}</span>
        <span className="text-sm text-text-muted">{t('upload.hint')}</span>
        <input
          type="file"
          accept=".gpx,application/gpx+xml"
          className="sr-only"
          onChange={onFile}
          disabled={parsing}
          aria-describedby="gpx-check-privacy"
        />
      </label>
      <p id="gpx-check-privacy" className="-mt-4 text-sm text-text-muted">
        {t('upload.privacy')}
      </p>

      {error ? (
        <Callout variant="critical" title={t(`errors.${error}.title`)}>
          {t(`errors.${error}.body`)}
        </Callout>
      ) : null}

      {checked ? <Report checked={checked} /> : null}
    </div>
  );
}
