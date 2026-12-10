import type { WeatherIconKind } from './WeatherIcon';

/** WMO weather interpretation codes returned by Open-Meteo, with an icon kind (see `WeatherIcon`) and a text key each. */
const CODES: Record<number, { icon: WeatherIconKind; key: string }> = {
  0: { icon: 'clear', key: 'clear' },
  1: { icon: 'mainlyClear', key: 'mainlyClear' },
  2: { icon: 'partlyCloudy', key: 'partlyCloudy' },
  3: { icon: 'overcast', key: 'overcast' },
  45: { icon: 'fog', key: 'fog' },
  48: { icon: 'fog', key: 'rimeFog' },
  51: { icon: 'drizzle', key: 'lightDrizzle' },
  53: { icon: 'drizzle', key: 'drizzle' },
  55: { icon: 'drizzle', key: 'denseDrizzle' },
  56: { icon: 'sleet', key: 'freezingDrizzle' },
  57: { icon: 'sleet', key: 'denseFreezingDrizzle' },
  61: { icon: 'rain', key: 'lightRain' },
  63: { icon: 'rain', key: 'rain' },
  65: { icon: 'rain', key: 'heavyRain' },
  66: { icon: 'sleet', key: 'freezingRain' },
  67: { icon: 'sleet', key: 'heavyFreezingRain' },
  71: { icon: 'snow', key: 'lightSnow' },
  73: { icon: 'snow', key: 'snow' },
  75: { icon: 'heavySnow', key: 'heavySnow' },
  77: { icon: 'hail', key: 'snowGrains' },
  80: { icon: 'drizzle', key: 'lightShowers' },
  81: { icon: 'rain', key: 'showers' },
  82: { icon: 'rain', key: 'heavyShowers' },
  85: { icon: 'snow', key: 'lightSnowShowers' },
  86: { icon: 'snow', key: 'heavySnowShowers' },
  95: { icon: 'thunderstorm', key: 'thunderstorm' },
  96: { icon: 'hail', key: 'thunderstormHail' },
  99: { icon: 'hail', key: 'heavyThunderstormHail' },
};

export const WMO_CODES = Object.keys(CODES).map(Number);

/** `null` for a missing or unlisted code: the caller shows "unknown", never a guess. */
export function describeCode(code: number | null): { icon: WeatherIconKind; key: string } | null {
  if (code === null) return null;
  return CODES[code] ?? null;
}
