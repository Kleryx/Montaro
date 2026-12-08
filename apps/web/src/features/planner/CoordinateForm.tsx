'use client';

import { Button, Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { parseCoordinates } from './coords';
import { usePlannerStore } from './store';

/** "Add a point by coordinates": the keyboard alternative to clicking the map. */
export function CoordinateForm() {
  const t = useTranslations('planner');
  const addWaypoint = usePlannerStore((state) => state.addWaypoint);
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const point = parseCoordinates(text);
    if (!point) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (addWaypoint(point.lon, point.lat)) setText('');
  };

  return (
    <form onSubmit={submit} className="space-y-2" noValidate>
      <Input
        label={t('coordinates.label')}
        hint={t('coordinates.hint')}
        error={invalid ? t('coordinates.invalid') : undefined}
        value={text}
        inputMode="decimal"
        autoComplete="off"
        onChange={(event) => {
          setText(event.target.value);
          setInvalid(false);
        }}
      />
      <Button type="submit" variant="secondary">
        {t('coordinates.submit')}
      </Button>
    </form>
  );
}
