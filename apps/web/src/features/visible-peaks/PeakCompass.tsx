'use client';

import { useFormatter, useTranslations } from 'next-intl';

import type { VisiblePeak } from './api';
import { Tag } from './Tag';

const SIZE = 640;
const C = SIZE / 2;
/** Radius of the outer ring; the rest of the square holds the compass letters. */
const R = 280;
const LABEL_FONT = 12;
const MAX_LABELS = 24;

/** A round ring step in km, so that the compass shows 3 or 4 rings. */
function ringStep(maxKm: number): number {
  for (const step of [1, 2, 5, 10, 20, 25, 50]) if (maxKm / step <= 4) return step;
  return 100;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * The visible peaks as a map seen from above: the observer in the middle, north up, every peak at
 * its bearing and distance (square-root scale, so the near peaks do not crowd the centre). Peaks
 * above the observer's horizon are drawn in the accent colour. The numbers match the list, which
 * is the text alternative; hovering one highlights the other.
 */
export function PeakCompass({
  peaks,
  activeId,
  onActive,
  onPick,
}: {
  peaks: VisiblePeak[];
  activeId: string | null;
  onActive: (id: string | null) => void;
  onPick: (id: string) => void;
}) {
  const t = useTranslations('visible-peaks');
  const format = useFormatter();

  const maxKm = Math.max(1, ...peaks.map((peak) => peak.distance_m / 1000));
  const step = ringStep(maxKm);
  const outerKm = Math.ceil(maxKm / step) * step;
  const radius = (km: number) => Math.sqrt(km / outerKm) * R;
  const rings = Array.from({ length: Math.round(outerKm / step) }, (_, i) => (i + 1) * step);

  const placed = peaks.map((peak, index) => {
    const a = (peak.bearing_deg * Math.PI) / 180;
    const r = radius(peak.distance_m / 1000);
    return {
      peak,
      index,
      x: C + Math.sin(a) * r,
      y: C - Math.cos(a) * r,
      above: peak.elevation_angle_deg >= 0,
    };
  });

  // Names only for the highest peaks that have room: the rest keep their number in the list.
  const taken: Box[] = placed.map((p) => ({ x0: p.x - 5, y0: p.y - 5, x1: p.x + 5, y1: p.y + 5 }));
  const labels = new Map<string, { x: number; y: number; anchor: 'start' | 'end' }>();
  for (const p of [...placed].sort((a, b) => b.peak.ele_m - a.peak.ele_m)) {
    if (labels.size >= MAX_LABELS) break;
    const width = p.peak.name.length * LABEL_FONT * 0.56;
    const anchor = p.x > C ? 'end' : 'start';
    const x = anchor === 'start' ? p.x + 8 : p.x - 8;
    const box = {
      x0: anchor === 'start' ? x : x - width,
      x1: anchor === 'start' ? x + width : x,
      y0: p.y - LABEL_FONT + 2,
      y1: p.y + 3,
    };
    if (box.x0 < 4 || box.x1 > SIZE - 4 || taken.some((other) => overlaps(box, other))) continue;
    taken.push(box);
    labels.set(p.peak.poi_id, { x, y: p.y + 3, anchor });
  }

  const cardinals = [
    { key: 'n', x: C, y: C - R - 14 },
    { key: 'e', x: C + R + 14, y: C + 4 },
    { key: 's', x: C, y: C + R + 22 },
    { key: 'w', x: C - R - 14, y: C + 4 },
  ] as const;

  return (
    <figure className="flex flex-col items-center gap-2">
      <svg
        role="img"
        aria-label={t('compass.label', { count: peaks.length })}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="peak-compass aspect-square w-full max-w-[640px] rounded-full"
        // The dark bar's colours, the same in every theme: in the dark theme `brand` is the lime
        // accent, which made the whole circle green (#1317).
        style={{ background: 'var(--mt-chrome)', color: 'var(--mt-on-chrome)' }}
        onMouseLeave={() => onActive(null)}
      >
        <style>{`
          .peak-compass .sweep { transform-origin: ${C}px ${C}px; opacity: 0; }
          .peak-compass .peak { opacity: 1; }
          @media (prefers-reduced-motion: no-preference) {
            .peak-compass .sweep { animation: pc-sweep 2.4s cubic-bezier(.45,0,.25,1) 1 both; }
            .peak-compass .peak { animation: pc-in .5s ease-out both; }
            .peak-compass .me { animation: pc-pulse 2.6s ease-out infinite; transform-origin: ${C}px ${C}px; }
          }
          @keyframes pc-sweep { 0% { transform: rotate(0deg); opacity: 1 } 85% { opacity: 1 } 100% { transform: rotate(360deg); opacity: 0 } }
          @keyframes pc-in { from { opacity: 0; transform: scale(.2) } to { opacity: 1; transform: scale(1) } }
          @keyframes pc-pulse { 0% { transform: scale(1); opacity: .55 } 100% { transform: scale(3.2); opacity: 0 } }
        `}</style>
        <defs>
          <radialGradient id="pc-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--mt-chrome-accent)" stopOpacity={0.14} />
            <stop offset="70%" stopColor="var(--mt-chrome-accent)" stopOpacity={0.03} />
            <stop offset="100%" stopColor="var(--mt-chrome-accent)" stopOpacity={0} />
          </radialGradient>
          <linearGradient id="pc-sweep" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--mt-chrome-accent)" stopOpacity={0} />
            <stop offset="100%" stopColor="var(--mt-chrome-accent)" stopOpacity={0.35} />
          </linearGradient>
        </defs>

        <circle cx={C} cy={C} r={R} fill="url(#pc-glow)" />
        {rings.map((km) => (
          <g key={km}>
            <circle
              cx={C}
              cy={C}
              r={radius(km)}
              fill="none"
              stroke="currentColor"
              strokeOpacity={km === outerKm ? 0.45 : 0.16}
              strokeDasharray={km === outerKm ? undefined : '2 4'}
            />
            {/* The distance sits on the ring itself, on a small plate that breaks the line. */}
            <RingLabel
              x={C + Math.sin(Math.PI / 4) * radius(km)}
              y={C - Math.cos(Math.PI / 4) * radius(km)}
            >
              {t('distance', { value: format.number(km) })}
            </RingLabel>
          </g>
        ))}
        {Array.from({ length: 12 }, (_, i) => i * 30).map((deg) => {
          const a = (deg * Math.PI) / 180;
          const inner = deg % 90 === 0 ? 0 : R - 8;
          return (
            <line
              key={deg}
              x1={C + Math.sin(a) * inner}
              y1={C - Math.cos(a) * inner}
              x2={C + Math.sin(a) * R}
              y2={C - Math.cos(a) * R}
              stroke="currentColor"
              strokeOpacity={deg % 90 === 0 ? 0.12 : 0.35}
            />
          );
        })}
        {cardinals.map((c) => (
          <text
            key={c.key}
            x={c.x}
            y={c.y}
            textAnchor="middle"
            fontSize={13}
            fontWeight={700}
            fill={c.key === 'n' ? 'var(--mt-chrome-accent)' : 'currentColor'}
          >
            {t(`cardinal.${c.key}`)}
          </text>
        ))}

        {/* The radar sweep that "finds" the peaks once, when the section appears. */}
        <path
          className="sweep"
          d={`M ${C} ${C} L ${C} ${C - R} A ${R} ${R} 0 0 1 ${C + R * Math.sin(Math.PI / 5)} ${C - R * Math.cos(Math.PI / 5)} Z`}
          fill="url(#pc-sweep)"
        />

        {placed.map((p) => {
          const label = labels.get(p.peak.poi_id);
          const size = 4.5;
          return (
            <g
              key={p.peak.poi_id}
              className="peak"
              style={{
                animationDelay: `${(p.peak.bearing_deg / 360) * 2 + 0.1}s`,
                transformOrigin: `${p.x}px ${p.y}px`,
                cursor: 'pointer',
              }}
              onMouseEnter={() => onActive(p.peak.poi_id)}
              onClick={() => onPick(p.peak.poi_id)}
              data-testid="compass-peak"
            >
              <circle cx={p.x} cy={p.y} r={9} fill="transparent" />
              <path
                d={`M ${p.x} ${p.y - size} L ${p.x + size} ${p.y + size * 0.8} L ${p.x - size} ${p.y + size * 0.8} Z`}
                fill={p.above ? 'var(--mt-chrome-accent)' : 'currentColor'}
                fillOpacity={p.above ? 1 : 0.7}
                pointerEvents="none"
              />
              {label && p.peak.poi_id !== activeId && (
                <text
                  x={label.x}
                  y={label.y}
                  textAnchor={label.anchor}
                  fontSize={LABEL_FONT}
                  fontWeight={500}
                  fill="currentColor"
                  fillOpacity={0.85}
                  pointerEvents="none"
                >
                  {p.peak.name}
                </text>
              )}
            </g>
          );
        })}

        {/* The selected peak, drawn last so nothing covers it: a disc, and its name on a pill
            beside the disc, towards the centre so it stays inside the circle. */}
        {(() => {
          const p = placed.find((item) => item.peak.poi_id === activeId);
          if (!p) return null;
          const right = p.x <= C;
          return (
            <g pointerEvents="none">
              <circle
                cx={p.x}
                cy={p.y}
                r={12}
                fill="var(--mt-chrome)"
                stroke="var(--mt-chrome-accent)"
                strokeWidth={1.5}
              />
              <path
                d={`M ${p.x} ${p.y - 6.5} L ${p.x + 6.5} ${p.y + 5.2} L ${p.x - 6.5} ${p.y + 5.2} Z`}
                fill={p.above ? 'var(--mt-chrome-accent)' : 'var(--mt-on-chrome)'}
              />
              <Tag
                x={right ? p.x + 18 : p.x - 18}
                y={p.y}
                anchor={right ? 'start' : 'end'}
                fill="var(--mt-chrome-accent)"
                color="var(--mt-chrome)"
              >
                {`${p.index + 1}. ${p.peak.name}`}
              </Tag>
            </g>
          );
        })()}

        <circle className="me" cx={C} cy={C} r={6} fill="var(--mt-chrome-accent)" />
        <circle
          cx={C}
          cy={C}
          r={5}
          fill="var(--mt-chrome-accent)"
          stroke="var(--mt-chrome)"
          strokeWidth={2}
        />
      </svg>
      <figcaption className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-text-muted">
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
            <path
              d="M6 1 L11 10 L1 10 Z"
              fill="var(--mt-chrome-accent)"
              stroke="var(--mt-chrome)"
            />
          </svg>
          {t('compass.above')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
            <path d="M6 1 L11 10 L1 10 Z" fill="var(--mt-text)" fillOpacity={0.7} />
          </svg>
          {t('compass.below')}
        </span>
        <span>{t('compass.caption')}</span>
      </figcaption>
    </figure>
  );
}

function RingLabel({ x, y, children }: { x: number; y: number; children: string }) {
  const width = children.length * 5.6 + 8;
  return (
    <g>
      <rect x={x - width / 2} y={y - 7} width={width} height={14} rx={7} fill="var(--mt-chrome)" />
      <text
        x={x}
        y={y + 3.5}
        textAnchor="middle"
        fontSize={9.5}
        fontWeight={600}
        fill="currentColor"
        fillOpacity={0.75}
      >
        {children}
      </text>
    </g>
  );
}
