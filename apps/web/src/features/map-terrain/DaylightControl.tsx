'use client';

import { sunTimes } from '@montaro/geo';
import { IconButton, Slider, Switch } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { useMap, useMapConfig } from '../map';
import { sunPosition } from './sunPosition';

/** The relief layer of the style (`hillshadeLayers` in `@montaro/map-style`). */
export const HILLSHADE_LAYER = 'hillshade';
const LIGHT_PROPERTIES = [
  'hillshade-illumination-anchor',
  'hillshade-illumination-direction',
  'hillshade-illumination-altitude',
] as const;
const STEP_MINUTES = 10;
/** A sun this low still lights the relief from its side instead of leaving it black. */
const MIN_ALTITUDE = 5;
const TIME_ZONE = 'Europe/Bucharest';

interface Day {
  sunrise: number;
  sunset: number;
}

/** Today's sunrise and sunset (ms) at the centre of the map; `null` without both. */
function todayAt(lat: number, lon: number): Day | null {
  const times = sunTimes(new Date(), lat, lon, TIME_ZONE);
  if (!times.sunrise || !times.sunset) return null;
  return { sunrise: times.sunrise.getTime(), sunset: times.sunset.getTime() };
}

function SunIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

export interface DaylightState {
  /** Whether the map has relief to light (the terrain source is configured). */
  available: boolean;
  /** Today's sunrise and sunset while the light follows the sun; `null` when it is off. */
  day: Day | null;
  /** Minutes after sunrise. */
  minute: number;
  setMinute: (minute: number) => void;
  setEnabled: (enabled: boolean) => void;
}

/**
 * „Lumina zilei”: while on, the light on the relief comes from where the sun is at the chosen
 * hour of today (sunrise to sunset at the centre of the map). Off, the map goes back to the
 * style's fixed light. Only the look of the relief: it says nothing about sun or shade on a trail.
 * The light properties are not animated by MapLibre, so moving the slider never animates.
 * Kept outside the layers panel, so the light stays when the panel closes.
 */
export function useDaylight(): DaylightState {
  const { map, styleVersion } = useMap();
  const config = useMapConfig();
  const [day, setDay] = useState<Day | null>(null);
  const [minute, setMinute] = useState(0);
  // Whether this control changed the light of the current style.
  const applied = useRef(false);

  const available = Boolean(map && config.data?.sources.terrain);

  useEffect(() => {
    if (!map || !map.getLayer(HILLSHADE_LAYER)) {
      applied.current = false;
      return;
    }
    if (day) {
      const center = map.getCenter();
      const sun = sunPosition(new Date(day.sunrise + minute * 60_000), center.lat, center.lng);
      map.setPaintProperty(HILLSHADE_LAYER, 'hillshade-illumination-anchor', 'map');
      map.setPaintProperty(
        HILLSHADE_LAYER,
        'hillshade-illumination-direction',
        Math.round(sun.azimuth),
      );
      map.setPaintProperty(
        HILLSHADE_LAYER,
        'hillshade-illumination-altitude',
        Math.round(Math.max(MIN_ALTITUDE, sun.elevation)),
      );
      applied.current = true;
    } else if (applied.current) {
      for (const property of LIGHT_PROPERTIES) {
        map.setPaintProperty(HILLSHADE_LAYER, property, undefined);
      }
      applied.current = false;
    }
  }, [map, styleVersion, day, minute]);

  const setEnabled = (enabled: boolean) => {
    if (!enabled || !map) {
      setDay(null);
      return;
    }
    const center = map.getCenter();
    const today = todayAt(center.lat, center.lng);
    if (!today) return;
    const length = Math.floor((today.sunset - today.sunrise) / 60_000);
    const now = Math.round((Date.now() - today.sunrise) / 60_000);
    // Now, when the sun is up; otherwise midday.
    const start = now >= 0 && now <= length ? now : Math.round(length / 2);
    setMinute(start - (start % STEP_MINUTES));
    setDay(today);
  };

  return { available, day, minute, setMinute, setEnabled };
}

function useFormatTime() {
  const locale = useLocale();
  return (ms: number) =>
    new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: TIME_ZONE,
    }).format(new Date(ms));
}

/** The hour slider with sunrise and sunset under it. */
function DaylightHour({ daylight, day }: { daylight: DaylightState; day: Day }) {
  const t = useTranslations('map-terrain');
  const formatTime = useFormatTime();
  const length = Math.floor((day.sunset - day.sunrise) / 60_000);
  return (
    <>
      <Slider
        label={t('daylight.hour')}
        min={0}
        max={length}
        step={STEP_MINUTES}
        value={[daylight.minute]}
        onValueChange={([value]) => daylight.setMinute(value ?? 0)}
        formatValue={(value) => formatTime(day.sunrise + value * 60_000)}
      />
      <p className="flex justify-between text-xs text-text-muted">
        <span>{t('daylight.sunrise', { time: formatTime(day.sunrise) })}</span>
        <span>{t('daylight.sunset', { time: formatTime(day.sunset) })}</span>
      </p>
      <p className="text-xs text-text-muted">{t('daylight.note')}</p>
    </>
  );
}

/** „Lumina zilei” in the layers panel: a switch, and the hour while it is on. */
export function DaylightGroup({ daylight, thumb }: { daylight: DaylightState; thumb?: ReactNode }) {
  const t = useTranslations('map-terrain');
  if (!daylight.available) return null;
  const day = daylight.day;
  return (
    <section
      aria-label={t('daylight.title')}
      className="mt-4 flex flex-col gap-3 border-t border-border pt-4"
    >
      <div className="flex items-center gap-3">
        {thumb}
        <Switch
          label={t('daylight.title')}
          checked={day !== null}
          onCheckedChange={daylight.setEnabled}
          className="flex-1"
        />
      </div>
      {day ? <DaylightHour daylight={daylight} day={day} /> : null}
    </section>
  );
}

/** The sun button with its own small panel, for maps without a layers panel. */
export function DaylightControl() {
  const t = useTranslations('map-terrain');
  const panelId = useId();
  const daylight = useDaylight();
  if (!daylight.available) return null;
  const day = daylight.day;
  const open = day !== null;

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        aria-label={t('daylight.toggle')}
        title={t('daylight.toggle')}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => daylight.setEnabled(!open)}
        className={`mt-press inline-flex size-11 items-center justify-center rounded-full border-2 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
          open
            ? 'border-brand bg-brand text-on-brand'
            : 'border-border-strong bg-surface text-text hover:bg-surface-muted'
        }`}
      >
        <SunIcon />
      </button>
      {day ? (
        <div
          id={panelId}
          role="group"
          aria-label={t('daylight.title')}
          className="mt-pop z-10 flex w-64 flex-col gap-2 rounded-card bg-surface p-3 text-sm text-text shadow-raised"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold">{t('daylight.title')}</p>
            <IconButton
              label={t('daylight.close')}
              icon={<span aria-hidden="true">×</span>}
              onClick={() => daylight.setEnabled(false)}
            />
          </div>
          <DaylightHour daylight={daylight} day={day} />
        </div>
      ) : null}
    </div>
  );
}
