import { useTranslations } from 'next-intl';

import type { VisiblePeak } from './api';

const WIDTH = 720;
const HEIGHT = 64;
const AXIS_Y = 40;
const TICKS = [
  { deg: 0, key: 'n' },
  { deg: 90, key: 'e' },
  { deg: 180, key: 's' },
  { deg: 270, key: 'w' },
  { deg: 360, key: 'n' },
] as const;

/**
 * A 0–360° strip with one numbered mark per peak, at its bearing. The numbers match the list
 * below, so the band never relies on colour; the list is the text alternative.
 */
export function PanoramaBand({ peaks }: { peaks: VisiblePeak[] }) {
  const t = useTranslations('visible-peaks');
  const x = (deg: number) => (deg / 360) * WIDTH;
  return (
    <figure className="flex flex-col gap-1">
      <svg
        role="img"
        aria-label={t('band.label', { count: peaks.length })}
        viewBox={`-12 0 ${WIDTH + 24} ${HEIGHT}`}
        className="h-16 w-full text-text"
        data-testid="panorama-band"
      >
        <line x1={0} x2={WIDTH} y1={AXIS_Y} y2={AXIS_Y} stroke="currentColor" strokeWidth={1} />
        {TICKS.map((tick) => (
          <g key={tick.deg}>
            <line
              x1={x(tick.deg)}
              x2={x(tick.deg)}
              y1={AXIS_Y}
              y2={AXIS_Y + 6}
              stroke="currentColor"
            />
            <text
              x={x(tick.deg)}
              y={HEIGHT - 4}
              textAnchor="middle"
              fontSize={11}
              fill="currentColor"
            >
              {t(`cardinal.${tick.key}`)}
            </text>
          </g>
        ))}
        {peaks.map((peak, index) => (
          <g key={peak.poi_id} data-testid="panorama-mark" data-bearing={peak.bearing_deg}>
            <line
              x1={x(peak.bearing_deg)}
              x2={x(peak.bearing_deg)}
              y1={18}
              y2={AXIS_Y}
              stroke="currentColor"
              strokeWidth={2}
            />
            <text
              x={x(peak.bearing_deg)}
              y={14}
              textAnchor="middle"
              fontSize={11}
              fontWeight={600}
              fill="currentColor"
            >
              {index + 1}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="text-sm text-text-muted">{t('band.caption')}</figcaption>
    </figure>
  );
}
