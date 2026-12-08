import { markingLabel, type Marking } from '@montaro/geo';
import { ImageResponse } from 'next/og';

import { formatLength } from '@/features/trail-page/format';
import type { TrailLoad } from '@/features/trail-page/load';
import type { Locale } from '@/i18n/routing';

import { SEO_MESSAGES } from './messages';

export const OG_SIZE = { width: 1200, height: 630 } as const;
export const OG_BACKGROUND = '#173F35';

// Same colours as the MarkingBadge of @montaro/ui; copied because that package also holds client
// components and this file runs only on the server.
const FILL = {
  red: '#D7263D',
  blue: '#1E5BB8',
  yellow: '#E8B400',
  other: '#6B7A70',
  unknown: '#6B7A70',
} as const;

function MarkingSymbol({ marking }: { marking: Marking | null }) {
  const fill = FILL[marking?.color ?? 'unknown'];
  const shape =
    marking?.shape === 'stripe' ? (
      <rect x="0" y="8" width="24" height="8" fill={fill} />
    ) : marking?.shape === 'cross' ? (
      <path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" fill={fill} />
    ) : marking?.shape === 'triangle' ? (
      <path d="M12 4 20 19H4z" fill={fill} />
    ) : marking?.shape === 'dot' ? (
      <circle cx="12" cy="12" r="6" fill={fill} />
    ) : (
      <path d="M8 8h8v8H8z" fill="none" stroke={fill} strokeWidth="2" strokeDasharray="2 2" />
    );
  return (
    <div
      style={{
        display: 'flex',
        background: '#fff',
        borderRadius: 12,
        padding: 8,
        marginRight: 24,
      }}
    >
      <svg width="72" height="72" viewBox="0 0 24 24">
        {shape}
      </svg>
    </div>
  );
}

interface Card {
  name: string;
  marking: Marking | null;
  markingText: string | null;
  length: string;
  ascent: string;
}

function cardFor(loaded: TrailLoad, locale: Locale): Card {
  const messages = SEO_MESSAGES[locale];
  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat(locale, { ...options, useGrouping: false }).format(value);
  if (loaded.kind !== 'ok') {
    const name = loaded.kind === 'retired' ? loaded.details.name : null;
    return {
      name: name || messages.imageFallbackName,
      marking: null,
      markingText: null,
      length: messages.imageUnknown,
      ascent: messages.imageUnknown,
    };
  }
  const { trail } = loaded;
  const marking = trail.marking;
  const known = marking && !(marking.shape === 'unknown' && marking.color === 'unknown');
  return {
    name: trail.name,
    marking: known ? marking : null,
    markingText: known ? markingLabel(marking, locale) : null,
    length: trail.length_m === null ? messages.imageUnknown : formatLength(trail.length_m, number),
    ascent:
      trail.ascent_m === null ? messages.imageUnknown : `${number(Math.round(trail.ascent_m))} m`,
  };
}

/** The 1200×630 social preview of a trail page. Unknown values say "unknown", never 0. */
export function renderTrailImage(loaded: TrailLoad, locale: Locale): ImageResponse {
  const messages = SEO_MESSAGES[locale];
  const card = cardFor(loaded, locale);
  const stat = (label: string, value: string) => (
    <div style={{ display: 'flex', flexDirection: 'column', marginRight: 64 }}>
      <div style={{ fontSize: 28, opacity: 0.75 }}>{label}</div>
      <div style={{ fontSize: 52, fontWeight: 700 }}>{value}</div>
    </div>
  );
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: OG_BACKGROUND,
        color: '#fff',
        padding: 72,
      }}
    >
      <div style={{ display: 'flex', fontSize: 40, fontWeight: 700 }}>{messages.brand}</div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', fontSize: 72, fontWeight: 700, lineHeight: 1.1 }}>
          {card.name}
        </div>
        {card.markingText ? (
          <div style={{ display: 'flex', alignItems: 'center', marginTop: 32, fontSize: 36 }}>
            <MarkingSymbol marking={card.marking} />
            <div style={{ display: 'flex' }}>{card.markingText}</div>
          </div>
        ) : null}
      </div>
      <div style={{ display: 'flex' }}>
        {stat(messages.imageLength, card.length)}
        {stat(messages.imageAscent, card.ascent)}
      </div>
    </div>,
    OG_SIZE,
  );
}
