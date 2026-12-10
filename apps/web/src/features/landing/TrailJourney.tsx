'use client';

import Image from 'next/image';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { blurOf } from './photos';

/** What stands at each stop on the trail, as on a hiking map. */
export type Poi = 'signpost' | 'hut' | 'spring' | 'shelter' | 'viewpoint';

export type JourneyItem = {
  key: string;
  href: string;
  title: string;
  body: string;
  icon: ReactNode;
};

export type JourneyStop = {
  key: string;
  poi: Poi;
  label: string;
  title: string;
  body: string;
  items: JourneyItem[];
  shot?: { src: string; width: number; height: number; color: string; alt: string };
};

const POI_COLORS: Record<Poi, string> = {
  signpost: '#C0392B',
  hut: '#8A5A2B',
  spring: '#1E7FD0',
  shelter: '#E8A23D',
  viewpoint: '#458134',
};

const POI_ICONS: Record<Poi, ReactNode> = {
  signpost: (
    <>
      <path d="M12 3v18M8 21h8" />
      <path d="M12 6h7l2 2.5-2 2.5h-7zM12 13H5l-2 2 2 2h7" />
    </>
  ),
  hut: (
    <>
      <path d="M3 11 12 4l9 7" />
      <path d="M5 10v10h14V10" />
      <path d="M10 20v-5h4v5" />
    </>
  ),
  spring: (
    <>
      <path d="M12 3c3 4 6 7.2 6 10.5a6 6 0 0 1-12 0C6 10.2 9 7 12 3z" />
      <path d="M9.5 14a2.5 2.5 0 0 0 2.5 2.5" />
    </>
  ),
  shelter: (
    <>
      <path d="M2 20 12 5l10 15z" />
      <path d="M12 20v-6" />
    </>
  ),
  viewpoint: (
    <>
      <circle cx="7" cy="15" r="3.5" />
      <circle cx="17" cy="15" r="3.5" />
      <path d="M10.5 15h3M5 11.5 7 5h3l1 4M19 11.5 17 5h-3l-1 4" />
    </>
  ),
};

/** A map pin for a stop: the colour and symbol of what stands there. */
function PoiPin({ poi, size = 20 }: { poi: Poi; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {POI_ICONS[poi]}
    </svg>
  );
}

const ICON = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

type Point = { x: number; y: number };

/** An S-shaped trail through the points, swinging left and right between them. */
function trailPath(points: Point[], swing: number): string {
  if (points.length < 2) return '';
  let d = `M${points[0]!.x} ${points[0]!.y}`;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const dy = b.y - a.y;
    const side = i % 2 === 0 ? 1 : -1;
    d += ` C${a.x + swing * side} ${a.y + dy * 0.35} ${b.x - swing * side} ${a.y + dy * 0.65} ${b.x} ${b.y}`;
  }
  return d;
}

/**
 * The tour of Montaro on the landing page: a marked trail runs down the page and a pin walks it as
 * the visitor scrolls, stopping at each part of the app. The content is plain HTML that reads in
 * order without JavaScript; the trail and the pin are decoration on top. With
 * `prefers-reduced-motion` the trail is drawn whole and the pin stays away.
 */
export function TrailJourney({
  title,
  lead,
  summit,
  stops,
}: {
  title: string;
  lead: string;
  summit: string;
  stops: JourneyStop[];
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const markerRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const summitRef = useRef<HTMLSpanElement>(null);
  const baseRef = useRef<SVGPathElement>(null);
  const doneRef = useRef<SVGPathElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  const lastLength = useRef(0);
  const lastX = useRef(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const samples = useRef<{ length: number; y: number }[]>([]);
  const markerYs = useRef<number[]>([]);
  const [geometry, setGeometry] = useState<{ d: string; width: number; height: number } | null>(
    null,
  );
  const [reached, setReached] = useState(-1);
  const [calm, setCalm] = useState(false);
  const [inView, setInView] = useState(false);

  // Where the markers are decides where the trail goes; measured again on every resize.
  const measure = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const box = container.getBoundingClientRect();
    const centre = (element: Element) => {
      const r = element.getBoundingClientRect();
      return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 };
    };
    const markers = markerRefs.current.filter((m): m is HTMLSpanElement => m !== null).map(centre);
    if (markers.length === 0 || !summitRef.current) return;
    const end = centre(summitRef.current);
    const narrow = box.width < 768;
    const points = [...markers, end];
    markerYs.current = markers.map((m) => m.y);
    setGeometry({ d: trailPath(points, narrow ? 14 : 56), width: box.width, height: box.height });
  }, []);

  useEffect(() => {
    setCalm(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    measure();
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [measure]);

  // A table of (length, height) along the trail, to find how far the pin has walked.
  useEffect(() => {
    const path = baseRef.current;
    if (!geometry || !path) return;
    const total = path.getTotalLength();
    const table = [];
    for (let i = 0; i <= 240; i += 1) {
      const length = (total * i) / 240;
      table.push({ length, y: path.getPointAtLength(length).y });
    }
    samples.current = table;
    if (doneRef.current) doneRef.current.style.strokeDasharray = `${total}`;
  }, [geometry]);

  useEffect(() => {
    if (!geometry) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const container = containerRef.current;
      const path = baseRef.current;
      const table = samples.current;
      if (!container || !path || table.length === 0) return;
      const total = table[table.length - 1]!.length;
      const top = container.getBoundingClientRect().top;
      const visible = top < window.innerHeight && top + geometry.height > 0;
      setInView(visible);
      // The pin walks to the height at 60% of the screen.
      const y = calm ? geometry.height : window.innerHeight * 0.6 - top;
      let length = 0;
      if (y >= table[table.length - 1]!.y) length = total;
      else if (y > table[0]!.y) {
        const i = table.findIndex((s) => s.y >= y);
        const a = table[i - 1]!;
        const b = table[i]!;
        length = a.length + ((y - a.y) / Math.max(b.y - a.y, 0.001)) * (b.length - a.length);
      }
      if (doneRef.current) doneRef.current.style.strokeDashoffset = `${total - length}`;
      const hiker = pinRef.current;
      if (hiker) {
        const p = path.getPointAtLength(length);
        hiker.style.transform = `translate(${p.x}px, ${p.y}px)`;
        hiker.style.opacity = length > 0 ? '1' : '0';
        // While the trail moves the legs walk; the hiker faces the way the trail turns.
        const moved = length - lastLength.current;
        if (Math.abs(moved) > 0.5) {
          hiker.dataset.walking = 'true';
          clearTimeout(stopTimer.current);
          stopTimer.current = setTimeout(() => {
            hiker.dataset.walking = 'false';
          }, 180);
          const dx = p.x - lastX.current;
          if (Math.abs(dx) > 0.3) hiker.dataset.facing = dx > 0 === moved > 0 ? 'right' : 'left';
        }
        lastLength.current = length;
        lastX.current = p.x;
      }
      const index = markerYs.current.filter((m) => m <= y + 1).length - 1;
      setReached(index);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [geometry, calm]);

  const current = stops[Math.max(reached, 0)];

  return (
    <section aria-labelledby="landing-journey" className="flex flex-col gap-10">
      <div className="flex flex-col gap-2">
        <h2 id="landing-journey" className="text-3xl font-bold tracking-[-0.025em]">
          {title}
        </h2>
        <p className="max-w-2xl text-lg text-text-muted">{lead}</p>
      </div>

      <div ref={containerRef} className="relative">
        {geometry ? (
          <svg
            aria-hidden="true"
            width={geometry.width}
            height={geometry.height}
            className="pointer-events-none absolute inset-0 overflow-visible"
          >
            <path
              ref={baseRef}
              d={geometry.d}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray="2 9"
              strokeLinecap="round"
              className="text-border-strong"
            />
            <path
              ref={doneRef}
              d={geometry.d}
              fill="none"
              stroke="currentColor"
              strokeWidth="3.5"
              strokeLinecap="round"
              className="text-brand"
            />
          </svg>
        ) : null}

        {geometry && !calm ? (
          <div
            ref={pinRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 z-10 opacity-0 transition-opacity duration-200"
          >
            <div className="mt-hiker -translate-x-1/2 -translate-y-full">
              {/* A hiker with a backpack and a pole; the legs swing while you scroll. */}
              <svg
                width="62"
                height="73"
                viewBox="0 0 44 52"
                className="overflow-visible text-brand [filter:drop-shadow(0_0_1.5px_var(--color-bg))_drop-shadow(0_0_1.5px_var(--color-bg))_drop-shadow(0_6px_8px_rgba(22,31,19,0.3))]"
              >
                <ellipse cx="22" cy="50" rx="11" ry="2.5" className="fill-text/15" />
                <g
                  className="mt-hiker-body"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <g className="mt-hiker-leg mt-hiker-leg-back" strokeWidth="4.5" opacity="0.7">
                    <path d="M21 29l1 9-1 9" />
                  </g>
                  <rect
                    x="10"
                    y="13"
                    width="9"
                    height="14"
                    rx="3"
                    fill="#94F477"
                    strokeWidth="2.5"
                  />
                  <path d="M21 15l1 14" strokeWidth="6" />
                  <g className="mt-hiker-arm" strokeWidth="3.5">
                    <path d="M22 17l5 6" />
                    <path d="M27 23l4 25" strokeWidth="2" />
                  </g>
                  <g className="mt-hiker-leg mt-hiker-leg-front" strokeWidth="4.5">
                    <path d="M21 29l1 9-1 9" />
                  </g>
                  <circle cx="22.5" cy="8" r="4.5" fill="currentColor" stroke="none" />
                </g>
              </svg>
            </div>
          </div>
        ) : null}

        <ol className="relative flex flex-col gap-20 md:gap-28">
          {stops.map((stop, index) => {
            const done = calm || index <= reached;
            return (
              <li
                key={stop.key}
                className="grid grid-cols-[40px_1fr] gap-x-4 md:grid-cols-[1fr_140px_1fr] md:gap-x-0"
              >
                {/* The waypoint on the trail: a pin for what stands at this part of the tour. */}
                <span
                  ref={(element) => {
                    markerRefs.current[index] = element;
                  }}
                  aria-hidden="true"
                  style={{ backgroundColor: POI_COLORS[stop.poi] }}
                  className={`relative z-[1] col-start-1 row-span-2 mt-1 flex size-10 items-center justify-center self-start rounded-full text-white shadow-[0_4px_12px_-4px_rgba(22,31,19,0.5)] ring-4 transition-[box-shadow,transform] duration-300 motion-reduce:transition-none md:col-start-2 md:row-start-1 md:mx-auto ${
                    done ? 'scale-110 ring-bg' : 'ring-bg/0 opacity-90'
                  }`}
                >
                  <PoiPin poi={stop.poi} />
                </span>

                <div
                  className={`col-start-2 flex flex-col gap-3 md:row-start-1 ${
                    index % 2 === 0 ? 'md:col-start-1 md:pr-10' : 'md:col-start-3 md:pl-10'
                  }`}
                >
                  <p className="text-sm font-medium text-text-muted">{stop.label}</p>
                  <h3 className="text-2xl font-bold tracking-[-0.025em] md:text-3xl">
                    {stop.title}
                  </h3>
                  <p className="max-w-md text-lg text-text-muted">{stop.body}</p>
                  <ul className="mt-2 flex flex-col gap-1">
                    {stop.items.map((item) => (
                      <li key={item.key}>
                        <Link
                          href={item.href}
                          className="group -mx-3 flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                        >
                          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-text transition-colors group-hover:bg-brand group-hover:text-on-brand motion-reduce:transition-none">
                            <svg {...ICON}>{item.icon}</svg>
                          </span>
                          <span className="flex flex-col">
                            <span className="font-semibold">{item.title}</span>
                            <span className="text-sm text-text-muted">{item.body}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>

                {stop.shot ? (
                  <div
                    className={`col-start-2 mt-6 md:row-start-1 md:mt-0 md:self-center ${
                      index % 2 === 0 ? 'md:col-start-3 md:pl-10' : 'md:col-start-1 md:pr-10'
                    }`}
                  >
                    <Image
                      src={stop.shot.src}
                      width={stop.shot.width}
                      height={stop.shot.height}
                      alt={stop.shot.alt}
                      sizes="(min-width: 1280px) 400px, (min-width: 768px) 33vw, 90vw"
                      loading="lazy"
                      placeholder="blur"
                      blurDataURL={blurOf(stop.shot.color)}
                      className="aspect-[4/3] w-full rounded-2xl border border-border object-cover object-top shadow-[0_16px_40px_-16px_rgba(22,31,19,0.35)]"
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>

        {/* The end of the trail: the peak, with a flag. */}
        <div className="mt-20 grid grid-cols-[40px_1fr] items-center gap-x-4 md:grid-cols-[1fr_140px_1fr] md:gap-x-0">
          <span
            ref={summitRef}
            aria-hidden="true"
            className="col-start-1 flex size-12 items-center justify-center rounded-full bg-brand text-on-brand md:col-start-2 md:mx-auto"
          >
            <svg {...ICON} width={20} height={20}>
              <path d="m2 21 7.5-12 4 6 2.5-3.5L22 21z" />
              <path d="M9.5 9V3l4 1.5-4 1.5" />
            </svg>
          </span>
          <a
            href="#landing-app"
            className="col-start-2 justify-self-start text-lg font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus md:col-start-3 md:pl-6"
          >
            {summit}
          </a>
        </div>
      </div>

      {/* Where the pin is: a small sign over the trail, at the bottom, while it is on screen. */}
      {!calm && current ? (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed bottom-5 left-1/2 z-20 hidden w-52 -translate-x-1/2 flex-col gap-1.5 rounded-2xl border border-border bg-surface/95 px-3 py-2.5 shadow-[0_12px_32px_-12px_rgba(22,31,19,0.35)] backdrop-blur transition-[opacity,translate] duration-300 lg:flex ${
            inView && reached >= 0 ? 'opacity-100' : 'translate-y-3 opacity-0'
          }`}
        >
          <span className="flex items-center gap-2">
            <span
              style={{ backgroundColor: POI_COLORS[current.poi] }}
              className="flex size-7 shrink-0 items-center justify-center rounded-full text-white"
            >
              <PoiPin poi={current.poi} size={15} />
            </span>
            <span className="truncate text-sm font-semibold">{current.title}</span>
          </span>
          <span className="flex gap-1">
            {stops.map((stop, index) => (
              <span
                key={stop.key}
                className={`h-1 flex-1 rounded-full transition-colors ${index <= reached ? 'bg-brand' : 'bg-border'}`}
              />
            ))}
          </span>
        </div>
      ) : null}
    </section>
  );
}
