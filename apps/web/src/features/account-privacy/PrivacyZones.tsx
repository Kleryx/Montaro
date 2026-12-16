'use client';

import { Button, Callout, EmptyState, Input, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { AggregateOptIn } from './AggregateOptIn';
import { CommunityProfileSettings } from './CommunityProfileSettings';
import { createZone, deleteZone, fetchZones, zonesKey } from './client';
import { CenterPicker, type CenterValue } from './CenterPicker';
import { privacyErrorKey } from './errors';
import { PlanBadgeOptIn } from './PlanBadgeOptIn';
import { TrailHeatOptIn } from './TrailHeatOptIn';
import { type FormErrors, parseCoordinate, validateZone } from './form';
import { LABEL_MAX, MAX_ZONES, RADII, type Radius, type Zone } from './schemas';

function AddZone({ disabled }: { disabled: boolean }) {
  const t = useTranslations('account-privacy');
  const queryClient = useQueryClient();
  const [label, setLabel] = useState('');
  const [center, setCenter] = useState<CenterValue>({ lat: '', lon: '' });
  const [radius, setRadius] = useState<Radius>(200);
  const [errors, setErrors] = useState<FormErrors>({});
  const [failure, setFailure] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: createZone,
    onSuccess: () => {
      setLabel('');
      setCenter({ lat: '', lon: '' });
      setRadius(200);
      setFailure(null);
      return queryClient.invalidateQueries({ queryKey: zonesKey });
    },
    onError: (error) => setFailure(t(`errors.${privacyErrorKey(error)}`)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const found = validateZone({ label, lat: center.lat, lon: center.lon });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const lat = parseCoordinate(center.lat, -90, 90);
    const lon = parseCoordinate(center.lon, -180, 180);
    if (lat === null || lon === null) return;
    add.mutate({ label: label.trim(), center: [lon, lat], radius_m: radius });
  }

  return (
    <form onSubmit={submit} noValidate className="flex max-w-xl flex-col gap-5">
      <h2 className="text-xl font-semibold">{t('form.title')}</h2>
      {failure ? <Callout variant="critical" title={failure} /> : null}
      <Input
        label={t('form.label')}
        hint={t('form.labelHint', { max: LABEL_MAX })}
        maxLength={LABEL_MAX}
        value={label}
        onChange={(event) => setLabel(event.target.value)}
        error={errors.label ? t(`form.errors.${errors.label}`) : undefined}
      />
      <CenterPicker value={center} onChange={setCenter} errors={errors} radius={radius} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-lg font-semibold">{t('form.radius')}</legend>
        {RADII.map((value) => (
          <label key={value} className="flex min-h-11 items-center gap-3">
            <input
              type="radio"
              name="radius"
              className="size-5"
              checked={radius === value}
              onChange={() => setRadius(value)}
            />
            {t('form.radiusOption', { meters: value })}
          </label>
        ))}
      </fieldset>
      <Button type="submit" className="self-start" disabled={disabled || add.isPending}>
        {add.isPending ? t('form.adding') : t('form.add')}
      </Button>
    </form>
  );
}

function ZoneList({ zones }: { zones: Zone[] }) {
  const t = useTranslations('account-privacy');
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: deleteZone,
    onSuccess: () => {
      setFailure(null);
      return queryClient.invalidateQueries({ queryKey: zonesKey });
    },
    onError: (error) => setFailure(t(`errors.${privacyErrorKey(error)}`)),
  });

  if (zones.length === 0) {
    return <EmptyState illustration="/illustrations/saved.svg" title={t('list.emptyTitle')} description={t('list.emptyBody')} />;
  }
  return (
    <div className="flex flex-col gap-3">
      {failure ? <Callout variant="critical" title={failure} /> : null}
      <ul className="flex flex-col gap-2" aria-label={t('list.label')}>
        {zones.map((zone) => (
          <li
            key={zone.id}
            className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-border-strong bg-surface p-3"
          >
            <div>
              <p className="font-medium">{zone.label}</p>
              <p className="text-sm text-text-muted">
                {t('list.radius', { meters: zone.radius_m })} ·{' '}
                {t('list.center', {
                  lat: zone.center[1].toFixed(5),
                  lon: zone.center[0].toFixed(5),
                })}
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              aria-label={t('list.delete', { label: zone.label })}
              disabled={remove.isPending}
              onClick={() => remove.mutate(zone.id)}
            >
              {t('list.deleteShort')}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** `/account/privacy`: the places around which shared activity points are hidden. */
export function PrivacyZones() {
  const t = useTranslations('account-privacy');
  const zones = useQuery({
    queryKey: zonesKey,
    queryFn: ({ signal }) => fetchZones(signal),
  });
  const full = zones.isSuccess && zones.data.items.length >= MAX_ZONES;
  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="max-w-prose">{t('intro')}</p>
      {zones.isPending ? <Skeleton className="h-32" label={t('loading')} /> : null}
      {zones.isError ? (
        <Callout variant="critical" title={t('loadError')}>
          {t(`errors.${privacyErrorKey(zones.error)}`)}
        </Callout>
      ) : null}
      {zones.isSuccess ? (
        <>
          <section aria-labelledby="zones-heading" className="flex flex-col gap-3">
            <h2 id="zones-heading" className="text-xl font-semibold">
              {t('list.title', { count: zones.data.items.length, max: MAX_ZONES })}
            </h2>
            <ZoneList zones={zones.data.items} />
          </section>
          {full ? <Callout variant="info" title={t('list.full', { max: MAX_ZONES })} /> : null}
          <AddZone disabled={full} />
        </>
      ) : null}
      <AggregateOptIn />
      <TrailHeatOptIn />
      <PlanBadgeOptIn />
      <CommunityProfileSettings />
    </section>
  );
}
