/**
 * How each compared trail is told apart. Colour is never the only difference: every trail also
 * has its own line style and marker shape, and its name is always written next to its value.
 * The colours are the marking tokens, which have a light and a dark value.
 */
export const SERIES = [
  { key: 'solid', color: 'var(--mt-mark-blue)', dash: undefined, marker: 'circle' },
  { key: 'dashed', color: 'var(--mt-mark-red)', dash: '10 5', marker: 'square' },
  { key: 'dotted', color: 'var(--mt-mark-green)', dash: '2 4', marker: 'diamond' },
] as const;

export type Series = (typeof SERIES)[number];

export function seriesAt(index: number): Series {
  return SERIES[index] ?? SERIES[0];
}

/** A small swatch: the series' line style and marker, drawn in its colour. */
export function SeriesSwatch({ series }: { series: Series }) {
  return (
    <svg aria-hidden="true" width="48" height="12" className="shrink-0">
      <line
        x1="0"
        x2="48"
        y1="6"
        y2="6"
        stroke={series.color}
        strokeWidth="2.5"
        strokeDasharray={series.dash}
      />
      <Marker series={series} x={24} y={6} size={5} />
    </svg>
  );
}

export function Marker({
  series,
  x,
  y,
  size,
}: {
  series: Series;
  x: number;
  y: number;
  size: number;
}) {
  const common = { fill: series.color, stroke: 'var(--mt-surface)', strokeWidth: 1.5 } as const;
  if (series.marker === 'circle') return <circle cx={x} cy={y} r={size} {...common} />;
  if (series.marker === 'square') {
    return <rect x={x - size} y={y - size} width={size * 2} height={size * 2} {...common} />;
  }
  return (
    <polygon
      points={`${x},${y - size - 1} ${x + size + 1},${y} ${x},${y + size + 1} ${x - size - 1},${y}`}
      {...common}
    />
  );
}
