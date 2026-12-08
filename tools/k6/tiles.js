// Tile-uri: 500 de cereri pe secundă, p95 sub 100 ms din cache (issue #224).
// Cererile se repetă pe un set mic de tile-uri versionate, ca să fie servite din cache
// (CDN sau Caddy); prima trecere încălzește cache-ul.
import { check } from 'k6';
import http from 'k6/http';

import { BASE_URL, TILES_P95_MS, TILES_URL, options as build } from './lib/config.js';

const SOURCE = __ENV.TILES_SOURCE || 'basemap';
// Bucegi, zoom 12-13.
const TILES = [
  [12, 2337, 1461],
  [12, 2338, 1461],
  [12, 2337, 1462],
  [12, 2338, 1462],
  [13, 4675, 2923],
  [13, 4676, 2923],
  [13, 4675, 2924],
  [13, 4676, 2924],
];

export const options = build(500, {
  'http_req_duration{scenario_name:tiles}': [`p(95)<${TILES_P95_MS}`],
});

export function setup() {
  if (__ENV.DATA_VERSION) return { version: __ENV.DATA_VERSION };
  const config = http.get(`${BASE_URL}/api/v1/map/config`);
  const version = config.status === 200 ? config.json('data_version') : null;
  if (!version) throw new Error('Nu am putut citi data_version din /api/v1/map/config.');
  return { version };
}

export default function (data) {
  const [z, x, y] = TILES[Math.floor(Math.random() * TILES.length)];
  const url = `${TILES_URL}/${SOURCE}/${z}/${x}/${y}?v=${encodeURIComponent(data.version)}`;
  const response = http.get(url, {
    tags: { scenario_name: 'tiles', name: 'GET tile' },
  });
  check(response, {
    'tile 200 sau 204': (r) => r.status === 200 || r.status === 204,
  });
}
