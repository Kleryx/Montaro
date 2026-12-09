'use client';

import { useEffect, useMemo, useRef } from 'react';

const W = 1000;
const H = 560;
const PAD = 70;
/** Seconds the marker takes along the line, and how long the finished line stays before it restarts. */
const RUN_MS = 16000;
const HOLD_MS = 3500;

/** Lon/lat points to the SVG box, keeping the shape (longitude is scaled by cos(lat)). */
function project(points: [number, number][]): string {
  const lat0 = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xy = points.map(([lon, lat]) => [lon * k, -lat] as const);
  const xs = xy.map((p) => p[0]);
  const ys = xy.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX || 1e-9;
  const spanY = Math.max(...ys) - minY || 1e-9;
  const scale = Math.min((W - 2 * PAD) / spanX, (H - 2 * PAD) / spanY);
  const offX = (W - spanX * scale) / 2;
  const offY = (H - spanY * scale) / 2;
  return xy
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${(offX + (x - minX) * scale).toFixed(1)} ${(offY + (y - minY) * scale).toFixed(1)}`)
    .join('');
}

/**
 * A real trail of the database, drawn as a line behind the hero and walked by a marker, like in the
 * videos after a hike (#685). Decoration only: hidden from screen readers. With
 * `prefers-reduced-motion` the whole line is shown and nothing moves.
 */
export function HeroRoute({ points }: { points: [number, number][] }) {
  const d = useMemo(() => project(points), [points]);
  const pathRef = useRef<SVGPathElement>(null);
  const markerRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const path = pathRef.current;
    const marker = markerRef.current;
    if (!path || !marker) return;
    const total = path.getTotalLength();
    path.style.strokeDasharray = `${total}`;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let start = 0;

    const draw = (progress: number) => {
      path.style.strokeDashoffset = `${total * (1 - progress)}`;
      const at = path.getPointAtLength(total * progress);
      marker.setAttribute('transform', `translate(${at.x} ${at.y})`);
    };
    const tick = (now: number) => {
      if (!start) start = now;
      const elapsed = (now - start) % (RUN_MS + HOLD_MS);
      draw(Math.min(1, elapsed / RUN_MS));
      frame = requestAnimationFrame(tick);
    };
    const apply = () => {
      cancelAnimationFrame(frame);
      start = 0;
      if (query.matches) {
        path.style.strokeDashoffset = '0';
        marker.setAttribute('visibility', 'hidden');
      } else {
        marker.removeAttribute('visibility');
        frame = requestAnimationFrame(tick);
      }
    };
    apply();
    query.addEventListener('change', apply);
    return () => {
      cancelAnimationFrame(frame);
      query.removeEventListener('change', apply);
    };
  }, [d]);

  return (
    <svg
      aria-hidden="true"
      data-testid="hero-route"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 -z-[5] h-full w-full opacity-60"
    >
      <path d={d} fill="none" stroke="#fff" strokeOpacity="0.25" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <path
        ref={pathRef}
        d={d}
        fill="none"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ strokeDasharray: 1, strokeDashoffset: 1 }}
      />
      <g ref={markerRef}>
        <circle r="14" fill="#D7263D" fillOpacity="0.35" />
        <circle r="7" fill="#D7263D" stroke="#fff" strokeWidth="2.5" />
      </g>
    </svg>
  );
}
