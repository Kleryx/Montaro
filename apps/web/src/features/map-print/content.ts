import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { CONTACTS } from '@montaro/safety-data';

import type { TrailDetail } from '@/features/trail-page/api';
import { formatLength, splitDuration } from '@/features/trail-page/format';

import { type PrintScale, scaleBar } from './scale';

type Translate = (key: string, values?: Record<string, string | number>) => string;
type FormatNumber = (value: number, options?: Intl.NumberFormatOptions) => string;

/** Every text printed on each page, already translated. */
export interface PdfContent {
  title: string;
  /** "Scara 1:25.000 · Pagina 1 din 3". */
  subtitle: (page: number, total: number) => string;
  /** "Tot traseul · Pagina 1 din 4". */
  overviewSubtitle: (total: number) => string;
  /** What the boxes and the S/F discs on the overview mean. */
  overviewLegend: string;
  startLetter: string;
  endLetter: string;
  stats: string;
  marking: string;
  emergency: string;
  generated: string;
  attribution: string;
  /** "1:25.000". */
  scale: string;
  scaleBarLabel: string;
  north: string;
}

const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

/** The map's and the trail's attribution texts, without repeats; OSM is always named. */
export function attributionTexts(mapTexts: readonly string[], trailTexts: readonly string[]) {
  const texts = [...new Set([...mapTexts, ...trailTexts].map((text) => text.trim()))].filter(
    Boolean,
  );
  if (!texts.some((text) => text.includes('OpenStreetMap'))) texts.unshift(OSM_ATTRIBUTION);
  return texts;
}

export function formatScale(scale: PrintScale, formatNumber: FormatNumber): string {
  return `1:${formatNumber(scale)}`;
}

/** Missing values are written "necunoscut" / "unknown", never 0. */
export function pdfContent(options: {
  trail: TrailDetail;
  scale: PrintScale;
  mapAttribution: readonly string[];
  locale: MarkingLocale;
  t: Translate;
  formatNumber: FormatNumber;
  formatDate: (date: Date) => string;
  generatedAt: Date;
}): PdfContent {
  const { trail, t, formatNumber } = options;
  const unknown = t('unknown');
  const meters = (value: number | null) =>
    value === null ? unknown : `${formatNumber(Math.round(value))} m`;
  const duration = trail.duration_s === null ? null : splitDuration(trail.duration_s);
  const stats = [
    `${t('pdf.stats.length')}: ${
      trail.length_m === null ? unknown : formatLength(trail.length_m, formatNumber)
    }`,
    `${t('pdf.stats.ascent')}: ${meters(trail.ascent_m)}`,
    `${t('pdf.stats.descent')}: ${meters(trail.descent_m)}`,
    `${t('pdf.stats.duration')}: ${
      duration === null
        ? unknown
        : t('pdf.stats.durationValue', { hours: duration.hours, minutes: duration.minutes })
    }`,
  ].join('   ');
  const scale = formatScale(options.scale, formatNumber);
  const bar = scaleBar(options.scale);

  return {
    title: trail.name,
    subtitle: (page, total) => t('pdf.subtitle', { scale, page, total }),
    overviewSubtitle: (total) => t('pdf.overviewSubtitle', { total }),
    overviewLegend: t('pdf.overviewLegend', { scale }),
    startLetter: t('pdf.startLetter'),
    endLetter: t('pdf.endLetter'),
    stats,
    marking: `${t('pdf.marking')}: ${
      trail.marking === null ? unknown : markingLabel(trail.marking, options.locale)
    }`,
    emergency: `${t('pdf.emergency')}: ${CONTACTS.map(
      (contact) => `${t(`pdf.contact.${contact.id}`)} ${contact.phone}`,
    ).join(' · ')}`,
    generated: t('pdf.generated', { date: options.formatDate(options.generatedAt) }),
    attribution: `${t('pdf.attribution')}: ${attributionTexts(
      options.mapAttribution,
      trail.attribution,
    ).join(' | ')}`,
    scale,
    scaleBarLabel: `${formatNumber(bar.meters / 1000)} km`,
    north: t('pdf.north'),
  };
}
