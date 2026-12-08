import type { Locale } from '@/i18n/routing';

/**
 * Texts of the search-engine metadata and of the social preview image. They live here, not in
 * `packages/i18n`, because that package is outside the files this feature may change; they move
 * to a `seo` namespace when the i18n package is next touched.
 */
export interface SeoMessages {
  brand: string;
  /** "Trail of 9.8 km" – the length part of the description. */
  descriptionLength: (length: string) => string;
  descriptionAscent: (ascent: string) => string;
  descriptionDuration: (duration: string) => string;
  /** Used when no statistic is known; it states nothing about the trail. */
  descriptionFallback: string;
  /** Wraps the comma-separated statistics, e.g. "Traseu de 9,8 km, 1150 m urcare." */
  descriptionSentence: (parts: string[]) => string;
  imageLength: string;
  imageAscent: string;
  imageUnknown: string;
  imageAlt: (name: string) => string;
  imageFallbackName: string;
}

const hoursMinutes = (hours: number, minutes: number): string =>
  [hours > 0 ? `${hours} h` : '', minutes > 0 || hours === 0 ? `${minutes} min` : '']
    .filter(Boolean)
    .join(' ');

export const SEO_MESSAGES: Record<Locale, SeoMessages> = {
  ro: {
    brand: 'Montaro',
    descriptionLength: (length) => `Traseu de ${length}`,
    descriptionAscent: (ascent) => `${ascent} urcare`,
    descriptionDuration: (duration) => `durată estimată ${duration}`,
    descriptionFallback: 'Detalii despre traseu pe Montaro.',
    descriptionSentence: (parts) => `${parts.join(', ')}.`,
    imageLength: 'Lungime',
    imageAscent: 'Urcare',
    imageUnknown: 'necunoscut',
    imageAlt: (name) => `${name} – Montaro`,
    imageFallbackName: 'Traseu',
  },
  en: {
    brand: 'Montaro',
    descriptionLength: (length) => `Trail of ${length}`,
    descriptionAscent: (ascent) => `${ascent} ascent`,
    descriptionDuration: (duration) => `estimated duration ${duration}`,
    descriptionFallback: 'Trail details on Montaro.',
    descriptionSentence: (parts) => `${parts.join(', ')}.`,
    imageLength: 'Length',
    imageAscent: 'Ascent',
    imageUnknown: 'unknown',
    imageAlt: (name) => `${name} – Montaro`,
    imageFallbackName: 'Trail',
  },
};

export { hoursMinutes };
