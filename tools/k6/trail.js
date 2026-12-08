// Detaliile unui traseu: 100 de cereri pe secundă, p95 sub 300 ms (issue #224).
import { check } from 'k6';
import http from 'k6/http';

import { API_P95_MS, BASE_URL, options as build } from './lib/config.js';

// Pe staging, TRAIL_SLUGS poate lista mai multe trasee, separate prin virgulă.
const SLUGS = (__ENV.TRAIL_SLUGS || 'poiana-cabana-exemplu').split(',').filter(Boolean);

export const options = build(100, {
  'http_req_duration{scenario_name:trail}': [`p(95)<${API_P95_MS}`],
});

export default function () {
  const slug = SLUGS[Math.floor(Math.random() * SLUGS.length)];
  const response = http.get(`${BASE_URL}/api/v1/trails/${encodeURIComponent(slug)}`, {
    tags: { scenario_name: 'trail', name: 'GET /api/v1/trails/{slug}' },
  });
  check(response, {
    'traseu 200': (r) => r.status === 200,
    'traseu are slug': (r) => r.json('slug') === slug,
  });
}
