'use client';

import { useFormatter, useTranslations } from 'next-intl';

import type { VisiblePeak } from './api';
import { Tag } from './Tag';

const W = 1000;
const H = 300;
const PAD = { left: 52, right: 16, top: 26, bottom: 30 };
/** Smallest distance (px) between two peaks in the chart. */
const GAP = 15;

/** A round step for the axis, so that it shows about `count` lines. */
function niceStep(span: number, count: number): number {
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * power) return m * power;
  return 10 * power;
}

/**
 * The visible peaks side by side: how far (x) and how high (y). The dashed line is the
 * observer's own altitude, so the peaks above it stand out. The list is the text alternative.
 */
export function PeakProfile({
  peaks,
  observerEle,
  activeId,
  onActive,
  onPick,
}: {
  peaks: VisiblePeak[];
  observerEle: number;
  activeId: string | null;
  onActive: (id: string | null) => void;
  onPick: (id: string) => void;
}) {
  const t = useTranslations('visible-peaks');
  const format = useFormatter();

  const maxKm = Math.max(1, ...peaks.map((p) => p.distance_m / 1000));
  const kmStep = niceStep(maxKm, 6);
  const outerKm = Math.ceil(maxKm / kmStep) * kmStep;
  const elevations = [observerEle, ...peaks.map((p) => p.ele_m)];
  const eleStep = niceStep(Math.max(...elevations) - Math.min(...elevations) || 100, 4);
  const minEle = Math.floor(Math.min(...elevations) / eleStep) * eleStep;
  const maxEle = Math.ceil(Math.max(...elevations) / eleStep) * eleStep;

  const x = (km: number) => PAD.left + (km / outerKm) * (W - PAD.left - PAD.right);
  const y = (m: number) => H - PAD.bottom - ((m - minEle) / (maxEle - minEle)) * (H - PAD.top - PAD.bottom);

  const kmTicks = Array.from({ length: Math.round(outerKm / kmStep) + 1 }, (_, i) => i * kmStep);
  const eleTicks = Array.from({ length: Math.round((maxEle - minEle) / eleStep) + 1 }, (_, i) => minEle + i * eleStep);
  // Peaks at about the same distance and height would cover each other: each one is moved
  // sideways, as little as possible, until it has its own spot. A thin line keeps it tied to its
  // true distance on the axis.
  const spots = new Map<string, number>();
  const taken: { x: number; y: number }[] = [];
  for (const p of [...peaks].sort((a, b) => a.distance_m - b.distance_m)) {
    const tx = x(p.distance_m / 1000);
    const ty = y(p.ele_m);
    let dx = tx;
    for (let k = 0; k < 40; k += 1) {
      const offset = (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * GAP;
      dx = Math.min(Math.max(tx + offset, PAD.left + 4), W - PAD.right - 4);
      if (taken.every((o) => Math.abs(o.x - dx) >= GAP || Math.abs(o.y - ty) >= GAP)) break;
    }
    taken.push({ x: dx, y: ty });
    spots.set(p.poi_id, dx);
  }
  const active = peaks.find((p) => p.poi_id === activeId);
  const activeIndex = active ? peaks.indexOf(active) : -1;

  return (
    <figure className="flex flex-col gap-1">
      <svg
        role="img"
        aria-label={t('profile.label', { count: peaks.length })}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full rounded-card border border-border"
        onMouseLeave={() => onActive(null)}
      >
        {eleTicks.map((m) => (
          <g key={m}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(m)} y2={y(m)} stroke="currentColor" strokeOpacity={0.08} />
            <text x={PAD.left - 8} y={y(m) + 4} textAnchor="end" fontSize={11} fill="currentColor" fillOpacity={0.6}>
              {t('elevation', { value: format.number(m) })}
            </text>
          </g>
        ))}
        {kmTicks.map((km) => (
          <text key={km} x={x(km)} y={H - 10} textAnchor="middle" fontSize={11} fill="currentColor" fillOpacity={0.6}>
            {t('distance', { value: format.number(km) })}
          </text>
        ))}

        {/* The observer's altitude. */}
        <line
          x1={PAD.left}
          x2={W - PAD.right}
          y1={y(observerEle)}
          y2={y(observerEle)}
          stroke="var(--mt-brand)"
          strokeDasharray="5 4"
          strokeOpacity={0.7}
        />
        <circle cx={x(0)} cy={y(observerEle)} r={5} fill="var(--mt-accent)" stroke="var(--mt-brand)" strokeWidth={2} />
        <text x={x(0) + 9} y={y(observerEle) - 8} fontSize={11} fontWeight={600} fill="currentColor">
          {t('profile.you', { value: format.number(Math.round(observerEle)) })}
        </text>

        {peaks.map((p) => {
          const above = p.elevation_angle_deg >= 0;
          const tx = x(p.distance_m / 1000);
          const px = spots.get(p.poi_id) ?? tx;
          const py = y(p.ele_m);
          const s = 5.5;
          return (
            <g key={p.poi_id} pointerEvents="none">
              <polyline
                points={`${px},${py + s} ${px},${H - PAD.bottom - 6} ${tx},${H - PAD.bottom}`}
                fill="none"
                stroke="currentColor"
                strokeOpacity={0.1}
              />
              <path
                d={`M ${px} ${py - s} L ${px + s} ${py + s * 0.8} L ${px - s} ${py + s * 0.8} Z`}
                fill={above ? 'var(--mt-accent)' : 'var(--mt-brand)'}
                stroke={above ? 'var(--mt-brand)' : 'none'}
                fillOpacity={above ? 1 : 0.75}
              />
            </g>
          );
        })}

        {active && (() => {
          const tx = x(active.distance_m / 1000);
          const px = spots.get(active.poi_id) ?? tx;
          const py = y(active.ele_m);
          const text = `${activeIndex + 1}. ${active.name} · ${t('elevation', { value: format.number(Math.round(active.ele_m)) })}`;
          const half = (text.length * 12.5 * 0.56 + 16) / 2;
          return (
            <g pointerEvents="none">
              <polyline
                points={`${px},${py} ${px},${H - PAD.bottom - 6} ${tx},${H - PAD.bottom}`}
                fill="none"
                stroke="var(--mt-brand)"
                strokeOpacity={0.6}
              />
              <circle cx={px} cy={py} r={12} fill="var(--mt-brand)" />
              <path
                d={`M ${px} ${py - 6.5} L ${px + 6.5} ${py + 5.2} L ${px - 6.5} ${py + 5.2} Z`}
                fill="var(--mt-accent)"
              />
              <Tag
                x={Math.min(Math.max(px, PAD.left + half), W - PAD.right - half)}
                y={py - 12 - 16 < 10 ? py + 12 + 16 : py - 12 - 16}
                anchor="middle"
                fill="var(--mt-brand)"
                color="var(--mt-on-brand)"
              >
                {text}
              </Tag>
            </g>
          );
        })()}

        {/* The areas that answer the pointer, the same size whatever is selected, so moving
            between two neighbours never flickers. The selected peak's larger disc lies under
            the others: near a neighbour, the neighbour wins. */}
        {active && (
          <circle
            cx={spots.get(active.poi_id)}
            cy={y(active.ele_m)}
            r={12}
            fill="transparent"
            style={{ cursor: 'pointer' }}
            onClick={() => onPick(active.poi_id)}
          />
        )}
        {peaks.map((p) => (
          <circle
            key={p.poi_id}
            data-testid="profile-peak"
            cx={spots.get(p.poi_id)}
            cy={y(p.ele_m)}
            r={GAP / 2 + 1}
            fill="transparent"
            style={{ cursor: 'pointer' }}
            onMouseEnter={() => onActive(p.poi_id)}
            onClick={() => onPick(p.poi_id)}
          />
        ))}
      </svg>
      <figcaption className="text-sm text-text-muted">{t('profile.caption')}</figcaption>
    </figure>
  );
}
