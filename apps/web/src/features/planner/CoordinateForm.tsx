'use client';

import { Button, Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useState } from 'react';

import { type CoordinatesProblem, parseCoordinates } from './coords';
import { usePlannerStore } from './store';

/**
 * "Add a point by coordinates": the keyboard alternative to clicking the map. It is optional: an
 * empty field is never an error (#1422), because the points are usually put on the map.
 */
export function CoordinateForm() {
  const t = useTranslations('planner');
  const addWaypoint = usePlannerStore((state) => state.addWaypoint);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<CoordinatesProblem | null>(null);
  const empty = text.trim() === '';

  // A point was added, moved or removed in some other way: an old message here would look like it
  // is about that point.
  const waypoints = usePlannerStore((state) => state.waypoints);
  useEffect(() => setProblem(null), [waypoints]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (empty) return;
    const point = parseCoordinates(text);
    if (typeof point === 'string') {
      setProblem(point);
      return;
    }
    setProblem(null);
    if (addWaypoint(point.lon, point.lat)) setText('');
  };

  return (
    <form onSubmit={submit} className="space-y-2" noValidate>
      <Input
        label={t('coordinates.label')}
        hint={t('coordinates.hint')}
        error={
          problem === 'format'
            ? t('coordinates.invalid')
            : problem === 'range'
              ? t('coordinates.outOfRange')
              : undefined
        }
        value={text}
        inputMode="decimal"
        autoComplete="off"
        onChange={(event) => {
          setText(event.target.value);
          setProblem(null);
        }}
      />
      <Button type="submit" variant="secondary" disabled={empty}>
        {t('coordinates.submit')}
      </Button>
    </form>
  );
}
