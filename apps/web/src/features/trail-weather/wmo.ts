/** WMO weather interpretation codes returned by Open-Meteo, with an icon and a text key each. */
const CODES: Record<number, { icon: string; key: string }> = {
  0: { icon: '☀️', key: 'clear' },
  1: { icon: '🌤️', key: 'mainlyClear' },
  2: { icon: '⛅', key: 'partlyCloudy' },
  3: { icon: '☁️', key: 'overcast' },
  45: { icon: '🌫️', key: 'fog' },
  48: { icon: '🌫️', key: 'rimeFog' },
  51: { icon: '🌦️', key: 'lightDrizzle' },
  53: { icon: '🌦️', key: 'drizzle' },
  55: { icon: '🌦️', key: 'denseDrizzle' },
  56: { icon: '🌧️', key: 'freezingDrizzle' },
  57: { icon: '🌧️', key: 'denseFreezingDrizzle' },
  61: { icon: '🌧️', key: 'lightRain' },
  63: { icon: '🌧️', key: 'rain' },
  65: { icon: '🌧️', key: 'heavyRain' },
  66: { icon: '🌧️', key: 'freezingRain' },
  67: { icon: '🌧️', key: 'heavyFreezingRain' },
  71: { icon: '🌨️', key: 'lightSnow' },
  73: { icon: '🌨️', key: 'snow' },
  75: { icon: '❄️', key: 'heavySnow' },
  77: { icon: '❄️', key: 'snowGrains' },
  80: { icon: '🌦️', key: 'lightShowers' },
  81: { icon: '🌧️', key: 'showers' },
  82: { icon: '🌧️', key: 'heavyShowers' },
  85: { icon: '🌨️', key: 'lightSnowShowers' },
  86: { icon: '🌨️', key: 'heavySnowShowers' },
  95: { icon: '⛈️', key: 'thunderstorm' },
  96: { icon: '⛈️', key: 'thunderstormHail' },
  99: { icon: '⛈️', key: 'heavyThunderstormHail' },
};

export const WMO_CODES = Object.keys(CODES).map(Number);

/** `null` for a missing or unlisted code: the caller shows "unknown", never a guess. */
export function describeCode(code: number | null): { icon: string; key: string } | null {
  if (code === null) return null;
  return CODES[code] ?? null;
}
