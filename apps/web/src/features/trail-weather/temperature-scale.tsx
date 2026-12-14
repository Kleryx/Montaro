import type { ReactNode } from 'react';

/**
 * A fixed temperature scale, cold blue to warm orange-red. Every step is a light background with
 * the same dark text, so the number stays readable (contrast above 7:1) in light and dark theme.
 * The number is always shown too: colour is never the only carrier of the value.
 */
export const TEMPERATURE_STEPS: { below: number; color: string }[] = [
  { below: -10, color: '#7DB3FF' },
  { below: -5, color: '#93C5FD' },
  { below: 0, color: '#BAE0FD' },
  { below: 5, color: '#BFEAF0' },
  { below: 10, color: '#C6F0D2' },
  { below: 15, color: '#E4F2A8' },
  { below: 20, color: '#FFE88A' },
  { below: 25, color: '#FFC76B' },
  { below: 30, color: '#FF9F5A' },
  { below: Number.POSITIVE_INFINITY, color: '#FF7A59' },
];

const TEXT = '#0F172A';

/** `null` for a missing or non-finite value: no colour is guessed. */
export function temperatureColor(celsius: number | null): string | null {
  if (celsius === null || !Number.isFinite(celsius)) return null;
  return TEMPERATURE_STEPS.find((step) => celsius < step.below)?.color ?? null;
}

/** The formatted temperature on its scale colour; without a known value, `fallback` as is. */
export function TemperatureBadge({
  celsius,
  children,
  fallback,
}: {
  celsius: number | null;
  children: ReactNode;
  fallback: ReactNode;
}) {
  const color = temperatureColor(celsius);
  if (color === null) return <>{fallback}</>;
  return (
    <span
      data-temperature-color={color}
      className="inline-block rounded-md px-1.5 py-0.5 font-semibold"
      style={{ backgroundColor: color, color: TEXT }}
    >
      {children}
    </span>
  );
}

/** A small strip showing the whole scale, for the legend. */
export function TemperatureLegend({ label, from, to }: { label: string; from: string; to: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
      <span>{label}</span>
      <span>{from}</span>
      <span aria-hidden="true" className="flex overflow-hidden rounded-sm border border-border">
        {TEMPERATURE_STEPS.map((step) => (
          <span key={step.color} className="h-3 w-5" style={{ backgroundColor: step.color }} />
        ))}
      </span>
      <span>{to}</span>
    </div>
  );
}
