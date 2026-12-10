'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { ApiError } from '@/lib/api';

import { areasKey, createArea, updateArea } from './client';
import { errorField, errorKey } from './display';
import {
  buildMultiPolygon,
  insideCoverage,
  isValidPosition,
  outlineError,
  type Position,
  samePoints,
} from './geometry';
import { type Area, type AreaPatch, NAME_MAX, NAME_MIN } from './schemas';

interface Props {
  /** The massif being edited; `null` for a new one. */
  area: Area | null;
  /** The corners of the outline, drawn on the map or typed in. */
  points: Position[];
  onPointsChange: (points: Position[]) => void;
  /** The corners the form started with (`null` when the stored outline cannot be edited). */
  initialPoints: Position[] | null;
  onSaved: (kind: 'created' | 'updated') => void;
  onCancel: () => void;
}

/** Name and outline of a massif; the outline is checked here and again by the API. */
export function AreaForm({
  area,
  points,
  onPointsChange,
  initialPoints,
  onSaved,
  onCancel,
}: Props) {
  const t = useTranslations('admin-areas');
  const queryClient = useQueryClient();
  const [name, setName] = useState(area?.name ?? '');
  const [lon, setLon] = useState('');
  const [lat, setLat] = useState('');
  const [coordError, setCoordError] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [geometryError, setGeometryError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const trimmed = name.trim().replace(/\s+/g, ' ');
  const geometry = buildMultiPolygon(points);
  const problem = points.length > 0 ? outlineError(points) : null;
  const outsideCoverage = points.some((p) => !insideCoverage(p));
  const geometryChanged =
    initialPoints === null ? points.length > 0 : !samePoints(points, initialPoints);

  const mutation = useMutation({
    mutationFn: (): Promise<Area> => {
      if (!area) {
        // `geometry` is checked before `mutate` is called.
        return createArea({ name: trimmed, geometry: geometry as NonNullable<typeof geometry> });
      }
      const patch: AreaPatch = { name: trimmed };
      if (geometryChanged && geometry) patch.geometry = geometry;
      return updateArea(area.id, patch);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: areasKey });
      onSaved(area ? 'updated' : 'created');
    },
    onError: (error) => {
      const key = errorKey(error);
      const message = t(`errors.${key}`);
      const code = error instanceof ApiError ? error.code : '';
      const field = errorField(code);
      setNameError(field === 'name' ? message : null);
      setGeometryError(field === 'geometry' ? message : null);
      setFormError(field === null ? message : null);
    },
  });

  const add = (point: Position) => onPointsChange([...points, point]);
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

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const badName = trimmed.length < NAME_MIN || trimmed.length > NAME_MAX;
    // A massif whose stored outline cannot be edited may be saved with a new name only.
    const needsGeometry = !area || geometryChanged;
    const badGeometry = needsGeometry && (geometry === null || outsideCoverage);
    setNameError(badName ? t('errors.nameRequired') : null);
    setGeometryError(
      badGeometry
        ? points.length === 0
          ? t('errors.geometryRequired')
          : t('errors.invalid_geometry')
        : null,
    );
    setFormError(null);
    if (badName || badGeometry) return;
    mutation.mutate();
  };

  const hasErrors = nameError !== null || geometryError !== null;

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Input
        label={t('form.name')}
        hint={t('form.nameHint')}
        value={name}
        maxLength={NAME_MAX + 20}
        onChange={(event) => setName(event.target.value)}
        error={nameError ?? undefined}
        autoComplete="off"
      />

      <fieldset className="space-y-3 rounded-card border border-border bg-surface p-4 shadow-card">
        <legend className="px-1 font-semibold">{t('draw.legend')}</legend>
        <p className="text-text-muted">{t('draw.hint')}</p>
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
            onClick={() => onPointsChange(points.slice(0, -1))}
          >
            {t('draw.undo')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={points.length === 0}
            onClick={() => onPointsChange([])}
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
          <p>{t('draw.points', { count: points.length })}</p>
          {area && initialPoints === null && points.length === 0 ? (
            <p className="text-text-muted">{t('draw.existingUnsupported')}</p>
          ) : null}
          {area && initialPoints !== null && !geometryChanged ? (
            <p className="text-text-muted">{t('draw.existingKept')}</p>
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
            <p className="text-text-muted">{t('draw.needMore')}</p>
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
          {geometry && !outsideCoverage ? <p>{t('draw.valid')}</p> : null}
        </div>
        {geometryError ? (
          <p role="alert" className="font-semibold text-critical-text">
            {geometryError}
          </p>
        ) : null}
      </fieldset>

      {formError ? (
        <Callout variant="critical" title={t('errors.generic')}>
          {formError}
        </Callout>
      ) : null}
      {hasErrors ? (
        <p role="alert" className="font-semibold text-critical-text">
          {t('form.fixErrors')}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? t('form.saving') : t('form.save')}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t('form.cancel')}
        </Button>
      </div>
    </form>
  );
}
