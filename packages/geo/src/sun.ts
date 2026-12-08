/** Sunrise, sunset and civil dusk with the NOAA solar calculator algorithm. */

export interface SunTimes {
  /** Sun's upper limb on the horizon (zenith 90.833°); `null` on days without sunrise. */
  sunrise: Date | null;
  /** Sun's upper limb on the horizon (zenith 90.833°); `null` on days without sunset. */
  sunset: Date | null;
  /** Sun 6° below the horizon (zenith 96°); `null` when it never gets that low. */
  civilDusk: Date | null;
}

const RAD = Math.PI / 180;
const ZENITH_SUNRISE = 90.833;
const ZENITH_CIVIL = 96;

/** The calendar day of `date` in `timeZone`, as year, month (1-12) and day. */
function calendarDay(date: Date, timeZone: string): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { y: get('year'), m: get('month'), d: get('day') };
}

/** Solar declination (radians) and equation of time (minutes) at Julian century `t`. */
function solarPosition(t: number): { declination: number; equationOfTime: number } {
  const meanLongitude = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
  const meanAnomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const m = meanAnomaly * RAD;
  const center =
    Math.sin(m) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(2 * m) * (0.019993 - 0.000101 * t) +
    Math.sin(3 * m) * 0.000289;
  const trueLongitude = meanLongitude + center;
  const omega = 125.04 - 1934.136 * t;
  const apparentLongitude = trueLongitude - 0.00569 - 0.00478 * Math.sin(omega * RAD);
  const meanObliquity =
    23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const obliquity = meanObliquity + 0.00256 * Math.cos(omega * RAD);
  const declination = Math.asin(Math.sin(obliquity * RAD) * Math.sin(apparentLongitude * RAD));
  const y = Math.tan((obliquity * RAD) / 2) ** 2;
  const l0 = meanLongitude * RAD;
  const equationOfTime =
    4 *
    (180 / Math.PI) *
    (y * Math.sin(2 * l0) -
      2 * eccentricity * Math.sin(m) +
      4 * eccentricity * y * Math.sin(m) * Math.cos(2 * l0) -
      0.5 * y * y * Math.sin(4 * l0) -
      1.25 * eccentricity * eccentricity * Math.sin(2 * m));
  return { declination, equationOfTime };
}

/**
 * Minutes after 00:00 UTC of `dayStartMs` at which the sun crosses `zenith`, going down
 * (`rising = false`) or up (`rising = true`); `null` when it never does that day.
 */
function crossing(
  dayStartMs: number,
  lat: number,
  lon: number,
  zenith: number,
  rising: boolean,
): number | null {
  const julianDay = (ms: number) => ms / 86_400_000 + 2440587.5;
  const century = (minutes: number) => (julianDay(dayStartMs + minutes * 60_000) - 2451545) / 36525;
  let minutes = rising ? 360 - lon * 4 : 1080 - lon * 4;
  // The sun's position changes during the day: refine once at the estimated time.
  for (let pass = 0; pass < 2; pass += 1) {
    const { declination, equationOfTime } = solarPosition(century(minutes));
    const cosHa =
      Math.cos(zenith * RAD) / (Math.cos(lat * RAD) * Math.cos(declination)) -
      Math.tan(lat * RAD) * Math.tan(declination);
    if (cosHa < -1 || cosHa > 1) return null;
    const hourAngle = Math.acos(cosHa) / RAD;
    minutes = 720 - 4 * (lon + (rising ? hourAngle : -hourAngle)) - equationOfTime;
  }
  return minutes;
}

/**
 * Sun times for the calendar day of `date` in `timeZone`, at `lat`, `lon` (degrees). Instants are
 * absolute `Date`s: format them in the zone you want to show. A time is `null` when the sun does
 * not rise, set or reach the civil twilight limit that day.
 */
export function sunTimes(
  date: Date,
  lat: number,
  lon: number,
  timeZone = 'Europe/Bucharest',
): SunTimes {
  const { y, m, d } = calendarDay(date, timeZone);
  const dayStartMs = Date.UTC(y, m - 1, d);
  const at = (zenith: number, rising: boolean): Date | null => {
    const minutes = crossing(dayStartMs, lat, lon, zenith, rising);
    return minutes === null ? null : new Date(dayStartMs + Math.round(minutes * 60_000));
  };
  return {
    sunrise: at(ZENITH_SUNRISE, true),
    sunset: at(ZENITH_SUNRISE, false),
    civilDusk: at(ZENITH_CIVIL, false),
  };
}
