'use client';

import { Button, Callout, Input, Select } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { RulesGate } from '../safety/RulesGate';
import { type PickedPlace, PlacePicker } from '../PlacePicker';

import { createTour, errorKey } from './api';
import {
  MAX_MEETING_PLACE,
  MAX_SPOTS,
  MAX_TOUR_TEXT,
  TOUR_LEVELS,
  type Tour,
  type TourLevel,
} from './schemas';

/** "Looking for tour partners": a trail, a day, the wanted level and the free places. */
export function TourForm({ onCreated }: { onCreated: (tour: Tour) => void }) {
  const t = useTranslations('community-partners');
  const id = useId();
  const [place, setPlace] = useState<PickedPlace | null>(null);
  const [day, setDay] = useState('');
  const [level, setLevel] = useState<TourLevel>('moderate');
  const [spots, setSpots] = useState('2');
  const [text, setText] = useState('');
  const [meeting, setMeeting] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'followers'>('followers');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const count = Number(spots);
  const spotsValid = Number.isInteger(count) && count >= 1 && count <= MAX_SPOTS;
  const blocked = place === null || day === '' || !spotsValid;

  async function submit(event: FormEvent, request: (run: () => void) => void) {
    event.preventDefault();
    if (blocked || busy || place === null) return;
    request(() => {
      setBusy(true);
      setError(null);
      createTour({
        trail_id: place.id,
        day,
        level,
        spots: count,
        text: text.trim(),
        meeting_place: meeting.trim() || null,
        visibility,
      })
        .then(onCreated)
        .catch((failure: unknown) => setError(failure))
        .finally(() => setBusy(false));
    });
  }

  return (
    <RulesGate>
      {(request) => (
        <form
          onSubmit={(event) => void submit(event, request)}
          className="flex flex-col gap-4"
          noValidate
        >
          <PlacePicker
            value={place}
            onChange={setPlace}
            onlyTrails
            required
            label={t('form.trail')}
          />
          <Input
            type="date"
            label={t('form.day')}
            required
            value={day}
            disabled={busy}
            onChange={(event) => setDay(event.target.value)}
          />
          <Select
            label={t('form.level')}
            value={level}
            onValueChange={(value) => setLevel(value as TourLevel)}
            options={TOUR_LEVELS.map((value) => ({ value, label: t(`level.${value}`) }))}
            hint={t('form.levelHint')}
            disabled={busy}
          />
          <Input
            type="number"
            label={t('form.spots')}
            hint={t('form.spotsHint', { max: MAX_SPOTS })}
            min={1}
            max={MAX_SPOTS}
            value={spots}
            disabled={busy}
            onChange={(event) => setSpots(event.target.value)}
          />
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-text`} className="text-sm font-medium">
              {t('form.text')}
            </label>
            <textarea
              id={`${id}-text`}
              value={text}
              maxLength={MAX_TOUR_TEXT}
              rows={4}
              disabled={busy}
              onChange={(event) => setText(event.target.value)}
              placeholder={t('form.textPlaceholder')}
              className="mt-ease min-h-24 w-full rounded-xl border-[1.5px] border-border-strong bg-surface p-3 text-base text-text placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-focus"
            />
          </div>
          <Input
            label={t('form.meeting')}
            hint={t('form.meetingHint')}
            maxLength={MAX_MEETING_PLACE}
            value={meeting}
            disabled={busy}
            onChange={(event) => setMeeting(event.target.value)}
          />
          <Select
            label={t('form.visibility')}
            value={visibility}
            onValueChange={(value) => setVisibility(value as 'public' | 'followers')}
            options={[
              { value: 'followers', label: t('visibility.followers') },
              { value: 'public', label: t('visibility.public') },
            ]}
            hint={t(`form.visibilityHint.${visibility}`)}
            disabled={busy}
          />
          <Callout variant="warning" title={t('warning.title')}>
            {t('warning.text')}
          </Callout>
          {error ? (
            <Callout variant="critical" title={t('form.failed')}>
              {t(`errors.${errorKey(error)}`)}
            </Callout>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-text-muted" role="status">
              {blocked && !busy ? t('form.needFields') : ''}
            </p>
            <Button type="submit" disabled={blocked || busy}>
              {busy ? t('form.creating') : t('form.submit')}
            </Button>
          </div>
        </form>
      )}
    </RulesGate>
  );
}
