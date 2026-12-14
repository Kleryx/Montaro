'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { type KeyboardEvent, type PointerEvent, useId, useMemo, useRef, useState } from 'react';

import { formatLength } from '@/features/trail-page/format';

import {
  continuousRuns,
  decimateRun,
  elevationExtent,
  invertScale,
  linearScale,
  linePath,
  localGrade,
  nearestIndex,
  placeLabels,
  type ProfilePart,
  type SteepSection,
  tableRows,
} from './geometry';

export interface ElevationProfileProps {
  distances: readonly number[];
  elevations: readonly (number | null)[];
  parts: readonly ProfilePart[];
  steepest: readonly SteepSection[];
  /** The cursor distance in metres, or `null` when there is none. */
  cursor: number | null;
  onCursorChange: (distance: number | null) => void;
}

const WIDTH = 640;
const HEIGHT = 240;
const MARGIN = { top: 14, right: 14, bottom: 30, left: 56 };
/** Grade labels: rows below the top of the plot and an estimated width per character (text-xs). */
const LABEL_ROWS = 2;
const LABEL_ROW_HEIGHT = 14;
const LABEL_CHAR_WIDTH = 7;

/** A generic elevation profile: SVG line with gaps, steepest sections, cursor and a table. */
export function ElevationProfile({
  distances,
  elevations,
  parts,
  steepest,
  cursor,
  onCursorChange,
}: ElevationProfileProps) {
  const t = useTranslations('trail-profile');
  const format = useFormatter();
  const tableId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [showTable, setShowTable] = useState(false);

  const total = distances.length > 0 ? (distances[distances.length - 1] as number) : 0;
  const extent = useMemo(() => elevationExtent(elevations), [elevations]);

  const plot = useMemo(() => {
    const [min, max] = extent ?? [0, 0];
    const pad = Math.max((max - min) * 0.08, 5);
    const x = linearScale([0, total], [MARGIN.left, WIDTH - MARGIN.right]);
    const y = linearScale([min - pad, max + pad], [HEIGHT - MARGIN.bottom, MARGIN.top]);
    return {
      x,
      y,
      xInverse: invertScale([0, total], [MARGIN.left, WIDTH - MARGIN.right]),
      min,
      max,
    };
  }, [extent, total]);

  const path = useMemo(() => {
    const x = (i: number) => plot.x(distances[i] as number);
    const y = (i: number) => plot.y(elevations[i] as number);
    // A long trail has thousands of samples for about 600 pixels: only what shows is drawn.
    const runs = continuousRuns(elevations, parts).map((run) => decimateRun(run, x, y));
    return linePath(runs, x, y);
  }, [distances, elevations, parts, plot]);

  // The table is built only when it is open: a long trail has thousands of rows.
  const rows = useMemo(
    () => (showTable ? tableRows(distances, elevations, 500) : []),
    [showTable, distances, elevations],
  );

  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    format.number(value, options);
  const meters = (value: number) => formatLength(value, number);
  const elevationText = (value: number | null) =>
    value === null ? t('unknown') : `${number(Math.round(value))} m`;

  if (distances.length === 0 || extent === null || total <= 0) {
    return <p className="text-text-muted">{t('noData')}</p>;
  }

  const index = cursor === null ? -1 : nearestIndex(distances, cursor);
  const cursorElevation = index >= 0 ? (elevations[index] ?? null) : null;
  const grade = index >= 0 ? localGrade(distances, elevations, parts, index) : null;
  const gradeText =
    grade === null
      ? t('unknown')
      : `${number(grade, { maximumFractionDigits: 0, signDisplay: 'exceptZero' })}%`;
  const announcement =
    cursor === null
      ? ''
      : t('cursor', {
          distance: meters(cursor),
          elevation: elevationText(cursorElevation),
          grade: gradeText,
        });

  const clamp = (value: number) => Math.min(total, Math.max(0, value));

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const step = total * 0.01;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const base = cursor ?? 0;
      const next = cursor === null ? 0 : base + (event.key === 'ArrowRight' ? step : -step);
      onCursorChange(clamp(next));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onCursorChange(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      onCursorChange(total);
    } else if (event.key === 'Escape') {
      onCursorChange(null);
    }
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const box = svg.getBoundingClientRect();
    if (box.width === 0) return;
    const svgX = ((event.clientX - box.left) / box.width) * WIDTH;
    onCursorChange(clamp(plot.xInverse(svgX)));
  };

  // Grade labels that would touch move to a second row or are left out (the band stays).
  const gradeLabels = steepest.map(
    (section) =>
      `${number(section.grade_pct, { maximumFractionDigits: 1, signDisplay: 'exceptZero' })}%`,
  );
  const gradeSlots = new Map(
    placeLabels(
      steepest.map((section, i) => ({
        x: (plot.x(section.start_m) + plot.x(section.end_m)) / 2,
        width: (gradeLabels[i]?.length ?? 0) * LABEL_CHAR_WIDTH,
        priority: Math.abs(section.grade_pct),
      })),
      { minX: MARGIN.left, maxX: WIDTH - MARGIN.right },
      LABEL_ROWS,
    ).map((slot) => [slot.index, slot]),
  );

  const cursorX = cursor === null ? null : plot.x(cursor);
  const yTicks = [plot.min, plot.max];

  return (
    <div className="flex flex-col gap-3">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="slider"
        tabIndex={0}
        aria-label={t('chartLabel')}
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={cursor === null ? undefined : Math.round(cursor)}
        aria-valuetext={announcement || t('chartHint')}
        className="h-auto w-full touch-pan-y text-text rounded-md border border-border bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        onKeyDown={onKeyDown}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerMove}
        onPointerLeave={() => onCursorChange(null)}
        data-testid="elevation-chart"
      >
        {steepest.map((section, sectionIndex) => {
          const x0 = plot.x(section.start_m);
          const x1 = plot.x(section.end_m);
          const slot = gradeSlots.get(sectionIndex);
          return (
            <g key={`${section.start_m}-${section.end_m}`} data-testid="steepest-section">
              <rect
                x={x0}
                y={MARGIN.top}
                width={Math.max(x1 - x0, 2)}
                height={HEIGHT - MARGIN.top - MARGIN.bottom}
                className="fill-current text-warning/25"
              />
              {slot ? (
                <text
                  x={slot.x}
                  y={MARGIN.top + 12 + slot.row * LABEL_ROW_HEIGHT}
                  textAnchor="middle"
                  className="fill-current text-xs font-semibold"
                >
                  {gradeLabels[sectionIndex]}
                </text>
              ) : null}
            </g>
          );
        })}
        {yTicks.map((value) => (
          <g key={value}>
            <line
              x1={MARGIN.left}
              x2={WIDTH - MARGIN.right}
              y1={plot.y(value)}
              y2={plot.y(value)}
              className="stroke-current text-border"
              strokeDasharray="3 3"
            />
            <text
              x={MARGIN.left - 6}
              y={plot.y(value) + 4}
              textAnchor="end"
              className="fill-current text-xs"
            >
              {`${number(Math.round(value))} m`}
            </text>
          </g>
        ))}
        <text x={MARGIN.left} y={HEIGHT - 8} className="fill-current text-xs">
          0
        </text>
        <text
          x={WIDTH - MARGIN.right}
          y={HEIGHT - 8}
          textAnchor="end"
          className="fill-current text-xs"
        >
          {meters(total)}
        </text>
        <path
          key={path}
          d={path}
          fill="none"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="stroke-current text-brand"
          data-testid="elevation-line"
        />
        {cursorX !== null ? (
          <g data-testid="elevation-cursor">
            <line
              x1={cursorX}
              x2={cursorX}
              y1={MARGIN.top}
              y2={HEIGHT - MARGIN.bottom}
              strokeWidth={1.5}
              className="stroke-current"
            />
            {cursorElevation !== null ? (
              <circle cx={cursorX} cy={plot.y(cursorElevation)} r={5} className="fill-current" />
            ) : null}
          </g>
        ) : null}
      </svg>

      <p className="min-h-6 text-sm" aria-live="polite" role="status" data-testid="cursor-readout">
        {announcement || t('chartHint')}
      </p>

      <button
        type="button"
        className="inline-flex min-h-11 min-w-11 items-center self-start rounded-md border border-border px-3 text-sm font-medium"
        aria-expanded={showTable}
        aria-controls={tableId}
        onClick={() => setShowTable((value) => !value)}
      >
        {showTable ? t('hideTable') : t('showTable')}
      </button>
      {showTable ? (
        <table id={tableId} className="w-full text-sm">
          <caption className="sr-only">{t('tableCaption')}</caption>
          <thead>
            <tr>
              <th scope="col" className="text-left">
                {t('tableDistance')}
              </th>
              <th scope="col" className="text-right">
                {t('tableElevation')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.distance_m}>
                <th scope="row" className="text-left font-normal">
                  {meters(row.distance_m)}
                </th>
                <td className="text-right">{elevationText(row.elevation_m)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}
