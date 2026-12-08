import { useTranslations } from 'next-intl';

import type { WeatherHour } from './api';
import { CHART_FIRST_HOUR, CHART_LAST_HOUR, localHourMinute } from './time';

const WIDTH = 640;
const HEIGHT = 240;
const LEFT = 48;
const RIGHT = 48;
const TOP = 16;
const PLOT_BOTTOM = 186;
const HOURS = CHART_LAST_HOUR - CHART_FIRST_HOUR + 1;

/** The hours from 06:00 to 21:00 (Romanian time), in order. */
export function chartHours(hourly: WeatherHour[]): WeatherHour[] {
  return hourly
    .filter((hour) => {
      const parsed = localHourMinute(hour.time);
      return parsed !== null && parsed.hour >= CHART_FIRST_HOUR && parsed.hour <= CHART_LAST_HOUR;
    })
    .sort((a, b) => a.time.localeCompare(b.time));
}

function hourOf(hour: WeatherHour): number {
  return localHourMinute(hour.time)?.hour ?? CHART_FIRST_HOUR;
}

/** Temperature as a line, precipitation as bars, gusts as text; drawn with plain SVG. */
export function WeatherChart({
  hours,
  pointLabel,
  formatNumber,
}: {
  hours: WeatherHour[];
  pointLabel: string;
  formatNumber: (value: number) => string;
}) {
  const t = useTranslations('trail-weather');
  const temps = hours.flatMap((h) => (h.temperature_c === null ? [] : [h.temperature_c]));
  const precips = hours.flatMap((h) => (h.precipitation_mm === null ? [] : [h.precipitation_mm]));
  if (temps.length === 0 && precips.length === 0 && hours.every((h) => h.wind_gusts_kmh === null)) {
    return <p className="text-text-muted italic">{t('chartNoData')}</p>;
  }

  const step = (WIDTH - LEFT - RIGHT) / (HOURS - 1);
  const x = (hour: number) => LEFT + (hour - CHART_FIRST_HOUR) * step;
  const minTemp = temps.length ? Math.floor(Math.min(...temps) - 1) : 0;
  const maxTemp = temps.length ? Math.ceil(Math.max(...temps) + 1) : 1;
  const tempRange = Math.max(1, maxTemp - minTemp);
  const yTemp = (value: number) =>
    PLOT_BOTTOM - ((value - minTemp) / tempRange) * (PLOT_BOTTOM - TOP);
  const maxPrecip = Math.max(1, ...precips);
  const barHeight = (value: number) => (value / maxPrecip) * (PLOT_BOTTOM - TOP) * 0.6;

  // The line breaks at every missing temperature: a gap is not interpolated.
  const segments: string[] = [];
  let current: string[] = [];
  for (const hour of hours) {
    if (hour.temperature_c === null) {
      if (current.length) segments.push(current.join(' '));
      current = [];
    } else {
      current.push(`${x(hourOf(hour)).toFixed(1)},${yTemp(hour.temperature_c).toFixed(1)}`);
    }
  }
  if (current.length) segments.push(current.join(' '));

  return (
    <div>
      <svg
        role="img"
        aria-labelledby="trail-weather-chart-title trail-weather-chart-desc"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="h-auto w-full text-text"
      >
        <title id="trail-weather-chart-title">{t('chartTitle')}</title>
        <desc id="trail-weather-chart-desc">{t('chartDescription', { point: pointLabel })}</desc>
        <line
          x1={LEFT}
          x2={WIDTH - RIGHT}
          y1={PLOT_BOTTOM}
          y2={PLOT_BOTTOM}
          className="stroke-border-strong"
        />
        {hours.map((hour) =>
          hour.precipitation_mm === null || hour.precipitation_mm <= 0 ? null : (
            <rect
              key={`p-${hour.time}`}
              x={x(hourOf(hour)) - 7}
              y={PLOT_BOTTOM - barHeight(hour.precipitation_mm)}
              width={14}
              height={barHeight(hour.precipitation_mm)}
              className="fill-border-strong"
            />
          ),
        )}
        {segments.map((points) => (
          <polyline
            key={points}
            points={points}
            fill="none"
            strokeWidth={2.5}
            className="stroke-brand"
          />
        ))}
        {hours.map((hour) =>
          hour.temperature_c === null ? null : (
            <circle
              key={`t-${hour.time}`}
              cx={x(hourOf(hour))}
              cy={yTemp(hour.temperature_c)}
              r={3}
              className="fill-surface stroke-brand"
              strokeWidth={2}
            />
          ),
        )}
        {temps.length ? (
          <>
            <text x={LEFT - 6} y={TOP + 4} textAnchor="end" fontSize={14} fill="currentColor">
              {formatNumber(maxTemp)}
            </text>
            <text x={LEFT - 6} y={PLOT_BOTTOM} textAnchor="end" fontSize={14} fill="currentColor">
              {formatNumber(minTemp)}
            </text>
            <text x={LEFT - 6} y={TOP - 6} textAnchor="end" fontSize={14} fill="currentColor">
              {t('chartTemperatureAxis')}
            </text>
          </>
        ) : null}
        {precips.length ? (
          <>
            <text x={WIDTH - RIGHT + 6} y={TOP - 6} fontSize={14} fill="currentColor">
              {t('chartPrecipitationAxis')}
            </text>
            <text x={WIDTH - RIGHT + 6} y={PLOT_BOTTOM} fontSize={14} fill="currentColor">
              0
            </text>
            <text
              x={WIDTH - RIGHT + 6}
              y={PLOT_BOTTOM - (PLOT_BOTTOM - TOP) * 0.6 + 4}
              fontSize={14}
              fill="currentColor"
            >
              {formatNumber(maxPrecip)}
            </text>
          </>
        ) : null}
        {Array.from({ length: HOURS }, (_, index) => CHART_FIRST_HOUR + index).map((hour) => (
          <text
            key={`h-${hour}`}
            x={x(hour)}
            y={PLOT_BOTTOM + 16}
            textAnchor="middle"
            fontSize={14}
            fill="currentColor"
          >
            {String(hour).padStart(2, '0')}
          </text>
        ))}
        {hours.map((hour) =>
          hour.wind_gusts_kmh === null ? null : (
            <text
              key={`g-${hour.time}`}
              x={x(hourOf(hour))}
              y={PLOT_BOTTOM + 42}
              textAnchor="middle"
              fontSize={14}
              fill="currentColor"
            >
              {formatNumber(Math.round(hour.wind_gusts_kmh))}
            </text>
          ),
        )}
      </svg>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-muted">
        <li>{t('legendTemperature')}</li>
        <li>{t('legendPrecipitation')}</li>
        <li>{t('legendGusts')}</li>
      </ul>
    </div>
  );
}
