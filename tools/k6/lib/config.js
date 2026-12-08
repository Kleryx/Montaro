// Configurația comună a scenariilor k6 (issue #224).
//
//   PROFILE=smoke (implicit): o iterație, pentru verificarea scenariilor pe serverul simulat.
//   PROFILE=load: debitul țintă al scenariului, doar pe staging sau pe un server local.
//
//   BASE_URL   API-ul, fără /api/v1 (implicit http://localhost:8787, serverul din tools/mock-api)
//   TILES_URL  baza tile-urilor, ca `tiles_base_url` din /api/v1/map/config
//   DATA_VERSION  valoarea lui `?v=` (implicit cea din /api/v1/map/config)
//   DURATION   durata testului de încărcare (implicit 2m)

export const PROFILE = __ENV.PROFILE || 'smoke';
export const BASE_URL = (__ENV.BASE_URL || 'http://localhost:8787').replace(/\/$/, '');
export const TILES_URL = (__ENV.TILES_URL || `${BASE_URL}/tiles`).replace(/\/$/, '');
export const DURATION = __ENV.DURATION || '2m';

/** Pragurile din bugetul de performanță (docs/operare/performanta.md). */
export const API_P95_MS = 300;
export const TILES_P95_MS = 100;

const ALLOWED_LOAD_HOST = /(^|\.)staging\.|^staging-|^localhost$|^127\.0\.0\.1$/;

function hostOf(url) {
  const match = /^https?:\/\/([^/:]+)/.exec(url);
  return match ? match[1] : '';
}

/** Testele de încărcare nu rulează niciodată pe producție. */
export function assertLoadTarget() {
  if (PROFILE !== 'load') return;
  for (const url of [BASE_URL, TILES_URL]) {
    const host = hostOf(url);
    if (!ALLOWED_LOAD_HOST.test(host)) {
      throw new Error(
        `Testul de încărcare rulează doar pe staging sau local, nu pe ${host || url}.`,
      );
    }
  }
}

/**
 * Opțiunile unui scenariu: o iterație la smoke, `rate` cereri pe secundă la load.
 * `thresholds` se aplică în ambele profiluri.
 */
export function options(rate, thresholds) {
  assertLoadTarget();
  const common = {
    thresholds: {
      http_req_failed: ['rate<0.01'],
      checks: ['rate>0.99'],
      ...thresholds,
    },
    summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
  };
  if (PROFILE === 'smoke') return { ...common, vus: 1, iterations: 1 };
  return {
    ...common,
    scenarios: {
      load: {
        executor: 'constant-arrival-rate',
        rate,
        timeUnit: '1s',
        duration: DURATION,
        preAllocatedVUs: Math.max(10, Math.ceil(rate / 2)),
        maxVUs: rate * 4,
      },
    },
  };
}
