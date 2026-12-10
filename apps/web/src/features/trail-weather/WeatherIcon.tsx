import type { ReactNode } from 'react';

/** The drawn icons: one per family of WMO codes, plus `unknown` for a missing or unlisted code. */
export type WeatherIconKind =
  | 'clear'
  | 'mainlyClear'
  | 'partlyCloudy'
  | 'overcast'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'sleet'
  | 'snow'
  | 'heavySnow'
  | 'hail'
  | 'thunderstorm'
  | 'unknown';

const SUN = '#F5A623';
const SUN_STROKE = '#B86E00';
const CLOUD = '#E3EAF2';
const CLOUD_DARK = '#9AA7B5';
const CLOUD_STROKE = '#5B6B7C';
const RAIN = '#2F7DE1';
const SNOW = '#5BB8F0';
const HAIL = '#6FA3C7';
const BOLT = '#F2C200';

function Sun({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const rays = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);
  return (
    <g stroke={SUN_STROKE} strokeWidth="1.5" strokeLinecap="round">
      {rays.map((a) => (
        <line
          key={a}
          x1={cx + Math.cos(a) * (r + 3)}
          y1={cy + Math.sin(a) * (r + 3)}
          x2={cx + Math.cos(a) * (r + 6)}
          y2={cy + Math.sin(a) * (r + 6)}
        />
      ))}
      <circle cx={cx} cy={cy} r={r} fill={SUN} />
    </g>
  );
}

function Cloud({ y = 0, dark = false }: { y?: number; dark?: boolean }) {
  return (
    <path
      transform={`translate(0 ${y})`}
      d="M17 38h19a7 7 0 0 0 1-13.9A10 10 0 0 0 18 22a8 8 0 0 0-1 16z"
      fill={dark ? CLOUD_DARK : CLOUD}
      stroke={CLOUD_STROKE}
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  );
}

function Drops({ color, slanted = true }: { color: string; slanted?: boolean }) {
  const dx = slanted ? -2 : 0;
  return (
    <g stroke={color} strokeWidth="2.2" strokeLinecap="round">
      {[19, 27, 35].map((x) => (
        <line key={x} x1={x + 2} y1="42" x2={x + 2 + dx} y2="47" />
      ))}
    </g>
  );
}

function Flakes({ color, x }: { color: string; x: number[] }) {
  return (
    <g stroke={color} strokeWidth="1.6" strokeLinecap="round">
      {x.map((cx, i) => {
        const cy = i % 2 === 0 ? 44 : 49;
        return (
          <g key={cx}>
            <line x1={cx - 2.5} y1={cy} x2={cx + 2.5} y2={cy} />
            <line x1={cx} y1={cy - 2.5} x2={cx} y2={cy + 2.5} />
            <line x1={cx - 1.8} y1={cy - 1.8} x2={cx + 1.8} y2={cy + 1.8} />
            <line x1={cx - 1.8} y1={cy + 1.8} x2={cx + 1.8} y2={cy - 1.8} />
          </g>
        );
      })}
    </g>
  );
}

function Bolt() {
  return (
    <path
      d="M29 38l-5 8h4l-2 7 8-10h-5l3-5z"
      fill={BOLT}
      stroke={SUN_STROKE}
      strokeWidth="1"
      strokeLinejoin="round"
    />
  );
}

const SHAPES: Record<WeatherIconKind, () => ReactNode> = {
  clear: () => <Sun cx={28} cy={28} r={10} />,
  mainlyClear: () => (
    <>
      <Sun cx={22} cy={22} r={8} />
      <g transform="translate(8 6) scale(.7)">
        <Cloud y={8} />
      </g>
    </>
  ),
  partlyCloudy: () => (
    <>
      <Sun cx={20} cy={20} r={8} />
      <g transform="translate(4 2)">
        <Cloud y={4} />
      </g>
    </>
  ),
  overcast: () => (
    <>
      <g transform="translate(8 -6) scale(.8)">
        <Cloud dark />
      </g>
      <Cloud y={4} />
    </>
  ),
  fog: () => (
    <>
      <Cloud y={-4} />
      <g stroke={CLOUD_STROKE} strokeWidth="2.2" strokeLinecap="round">
        <line x1="14" y1="38" x2="42" y2="38" />
        <line x1="18" y1="44" x2="46" y2="44" />
        <line x1="14" y1="50" x2="38" y2="50" />
      </g>
    </>
  ),
  drizzle: () => (
    <>
      <Sun cx={40} cy={16} r={6} />
      <Cloud y={-2} />
      <Drops color={RAIN} />
    </>
  ),
  rain: () => (
    <>
      <Cloud y={-2} dark />
      <Drops color={RAIN} />
    </>
  ),
  sleet: () => (
    <>
      <Cloud y={-2} dark />
      <line x1="21" y1="42" x2="19" y2="47" stroke={RAIN} strokeWidth="2.2" strokeLinecap="round" />
      <Flakes color={SNOW} x={[32]} />
      <line x1="39" y1="42" x2="37" y2="47" stroke={RAIN} strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  snow: () => (
    <>
      <Cloud y={-2} />
      <Flakes color={SNOW} x={[20, 30, 40]} />
    </>
  ),
  heavySnow: () => (
    <>
      <Cloud y={-4} dark />
      <Flakes color={SNOW} x={[17, 25, 33, 41]} />
    </>
  ),
  hail: () => (
    <>
      <Cloud y={-2} dark />
      <g fill={HAIL} stroke={CLOUD_STROKE} strokeWidth="1">
        <circle cx="20" cy="45" r="2.6" />
        <circle cx="29" cy="49" r="2.6" />
        <circle cx="38" cy="45" r="2.6" />
      </g>
    </>
  ),
  thunderstorm: () => (
    <>
      <Cloud y={-4} dark />
      <Bolt />
    </>
  ),
  unknown: () => (
    <>
      <circle cx="28" cy="28" r="14" fill={CLOUD} stroke={CLOUD_STROKE} strokeWidth="2" strokeDasharray="4 3" />
      <text
        x="28"
        y="34"
        textAnchor="middle"
        fontSize="18"
        fontWeight="700"
        fill={CLOUD_STROKE}
        fontFamily="sans-serif"
      >
        ?
      </text>
    </>
  ),
};

/**
 * A coloured weather icon, drawn in SVG. It is decorative: the weather is always written next to
 * it, so the meaning never rests on the picture or its colours alone.
 */
export function WeatherIcon({
  kind,
  size = 28,
  className,
}: {
  kind: WeatherIconKind;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 56 56"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {SHAPES[kind]()}
    </svg>
  );
}
