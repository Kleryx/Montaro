import type { useTranslations } from 'use-intl';

type Translate = ReturnType<typeof useTranslations>;

const KNOWN_COLORS = ['red', 'blue', 'yellow'];
const KNOWN_SHAPES = ['stripe', 'cross', 'triangle', 'dot'];
/** Shapes whose Romanian name is masculine/neuter (triunghi, punct). */
const MASCULINE_SHAPES: ReadonlySet<string> = new Set(['triangle', 'dot']);

/** "bandă roșie": the colour agrees with the shape; unknown data says "marcaj necunoscut". */
export function markingText(
  t: Translate,
  marking: { shape: string; color: string } | null | undefined,
): string {
  if (!marking) return t('card.markingUnknown');
  const known = KNOWN_COLORS.includes(marking.color);
  if (KNOWN_SHAPES.includes(marking.shape)) {
    return known
      ? t(`card.markingShapes.${marking.shape}`, {
          // „bandă/cruce roșie” but „triunghi/punct roșu”: the colour agrees with the shape.
          color: t(`card.${MASCULINE_SHAPES.has(marking.shape) ? 'colorsMasculine' : 'colors'}.${marking.color}`),
        })
      : t('card.markingUnknown');
  }
  if (known) return t('card.markingColorOnly', { color: t(`card.colorsMasculine.${marking.color}`) });
  return marking.color === 'other' ? t('card.markingOtherColor') : t('card.markingUnknown');
}

export function formatLength(
  t: Translate,
  meters: number | null | undefined,
  locale: string,
): string {
  if (meters === null || meters === undefined) return t('card.unknown');
  if (meters >= 1000) {
    const km = (meters / 1000).toLocaleString(locale, { maximumFractionDigits: 1 });
    return t('card.km', { value: km });
  }
  return t('card.m', { value: Math.round(meters).toLocaleString(locale) });
}

export function formatAscent(
  t: Translate,
  meters: number | null | undefined,
  locale: string,
): string {
  if (meters === null || meters === undefined) return t('card.unknown');
  return t('card.m', { value: Math.round(meters).toLocaleString(locale) });
}

export function formatDuration(t: Translate, seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return t('card.unknown');
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return t('card.minutes', { value: rest });
  return rest === 0 ? t('card.hours', { value: hours }) : t('card.hoursMinutes', { hours, minutes: rest });
}

/** "bandă roșie · 9,8 km" for the search suggestions of a trail. */
export function suggestionTrailLine(
  t: Translate,
  item: { marking?: { shape: string; color: string } | null; length_m?: number | null },
  locale: string,
): string {
  return `${markingText(t, item.marking)} · ${formatLength(t, item.length_m, locale)}`;
}
