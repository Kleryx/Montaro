'use client';

import { Button, Callout, Input, SegmentedControl } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';

import { DrawMap } from './DrawMap';
import {
  buildGeometry,
  type DrawMode,
  drawError,
  insideCoverage,
  isValidPosition,
  leavesArea,
  MIN_POINTS,
  type Position,
} from './geometry';
import type { Geometry } from './schemas';

export interface Drawing {
  mode: DrawMode;
  points: Position[];
}

export type AreaState =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'unknown' }
  | { status: 'ready'; names: string[]; geometry: Geometry | null };

interface Props {
  drawing: Drawing;
  onChange: (drawing: Drawing) => void;
  /** Error from validation or from the API (`invalid_geometry`, `outside_coverage`, `403`). */
  error?: string;
  area: AreaState;
  /** The stored zone cannot be edited as a drawing (e.g. a multi-part shape). */
  unsupportedExisting?: boolean;
}

/** Draws the alert zone: shape, map clicks and keyboard coordinates; flags a drawing outside the park area. */
export function GeometryEditor({ drawing, onChange, error, area, unsupportedExisting }: Props) {
  const t = useTranslations('admin-alerts');
  const [lon, setLon] = useState('');
  const [lat, setLat] = useState('');
  const [coordError, setCoordError] = useState(false);
  const { mode, points } = drawing;

  const add = useCallback(
    (point: Position) => {
      onChange({ mode, points: mode === 'point' ? [point] : [...points, point] });
    },
    [mode, points, onChange],
  );

  const geometry = buildGeometry(mode, points);
  const problem = points.length > 0 ? drawError(mode, points) : null;
  const outsideCoverage = points.some((p) => !insideCoverage(p));
  const areaGeometry = area.status === 'ready' ? area.geometry : null;
  const outsideArea = geometry && areaGeometry ? leavesArea(geometry, areaGeometry) : false;

  const addCoordinates = () => {
    const x = Number(lon.replace(',', '.'));
    const y = Number(lat.replace(',', '.'));
    if (lon.trim() === '' || lat.trim() === '' || !isValidPosition(x, y)) {
      setCoordError(true);
      return;
    }
    setCoordError(false);
    add([x, y]);
    setLon('');
    setLat('');
  };

  return (
    <fieldset className="space-y-3 rounded-card border border-border bg-surface p-4 shadow-card">
      <legend className="px-1 font-semibold">{t('draw.legend')}</legend>
      <p className="text-text-muted">{t('draw.hint')}</p>

      {area.status !== 'none' ? (
        <div aria-live="polite">
          {area.status === 'loading' ? <p>{t('scope.loading')}</p> : null}
          {area.status === 'unknown' ? (
            <Callout variant="warning" title={t('scope.title')}>
              {t('scope.unknown')}
            </Callout>
          ) : null}
          {area.status === 'ready' ? (
            <Callout variant={outsideArea ? 'warning' : 'info'} title={t('scope.title')}>
              <p>
                {t('scope.body', {
                  areas: area.names.length > 0 ? area.names.join(', ') : t('scope.areaUnnamed'),
                })}
              </p>
              {geometry && areaGeometry ? (
                <p className="mt-1 font-semibold">
                  {outsideArea ? t('scope.outside') : t('scope.inside')}
                </p>
              ) : null}
            </Callout>
          ) : null}
        </div>
      ) : null}

      <SegmentedControl
        label={t('draw.mode')}
        value={mode}
        onValueChange={(next) => onChange({ mode: next as DrawMode, points: [] })}
        options={[
          { value: 'point', label: t('draw.point') },
          { value: 'line', label: t('draw.line') },
          { value: 'polygon', label: t('draw.polygon') },
        ]}
      />

      <DrawMap mode={mode} points={points} area={areaGeometry} onAdd={add} />

      <div className="flex flex-wrap items-end gap-2">
        <Input
          label={t('draw.lon')}
          inputMode="decimal"
          value={lon}
          onChange={(event) => setLon(event.target.value)}
          className="w-36"
        />
        <Input
          label={t('draw.lat')}
          inputMode="decimal"
          value={lat}
          onChange={(event) => setLat(event.target.value)}
          className="w-36"
        />
        <Button type="button" variant="secondary" onClick={addCoordinates}>
          {t('draw.addPoint')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={points.length === 0}
          onClick={() => onChange({ mode, points: points.slice(0, -1) })}
        >
          {t('draw.undo')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={points.length === 0}
          onClick={() => onChange({ mode, points: [] })}
        >
          {t('draw.clear')}
        </Button>
      </div>
      {coordError ? (
        <p role="alert" className="font-semibold text-critical-text">
          {t('draw.invalidCoordinates')}
        </p>
      ) : null}

      <div aria-live="polite" className="space-y-1">
        <p>{points.length === 0 ? t('draw.none') : t('draw.points', { count: points.length })}</p>
        {unsupportedExisting && points.length === 0 ? (
          <p className="text-text-muted">{t('draw.existingUnsupported')}</p>
        ) : null}
        {points.length > 0 ? (
          <ol className="list-decimal pl-6 text-sm">
            {points.map((point, index) => (
              <li key={`${index}-${point.join(',')}`}>
                {t('draw.pointItem', {
                  index: index + 1,
                  lon: point[0].toFixed(5),
                  lat: point[1].toFixed(5),
                })}
              </li>
            ))}
          </ol>
        ) : null}
        {problem === 'tooFewPoints' ? (
          <p className="text-text-muted">{t('draw.needMore', { count: MIN_POINTS[mode] })}</p>
        ) : null}
        {problem === 'selfIntersecting' ? (
          <p className="font-semibold text-critical-text">{t('draw.selfIntersecting')}</p>
        ) : null}
        {problem === 'duplicate' ? (
          <p className="font-semibold text-critical-text">{t('draw.duplicate')}</p>
        ) : null}
        {outsideCoverage ? (
          <p className="font-semibold text-critical-text">{t('draw.outsideCoverage')}</p>
        ) : null}
        {geometry && !outsideCoverage ? (
          <p>{t('draw.valid', { kind: t(`draw.kind.${mode}`) })}</p>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="font-semibold text-critical-text">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
