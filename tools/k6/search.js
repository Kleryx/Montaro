// Căutare: 50 de cereri pe secundă, p95 sub 300 ms (issue #224).
import { check } from 'k6';
import http from 'k6/http';

import { API_P95_MS, BASE_URL, options as build } from './lib/config.js';

const QUERIES = ['omu', 'babele', 'piatra craiului', 'cabana', 'retezat', 'bucegi', 'ciucas'];

export const options = build(50, {
  'http_req_duration{scenario_name:search}': [`p(95)<${API_P95_MS}`],
});

export default function () {
  const q = QUERIES[Math.floor(Math.random() * QUERIES.length)];
  const response = http.get(`${BASE_URL}/api/v1/search?q=${encodeURIComponent(q)}`, {
    tags: { scenario_name: 'search', name: 'GET /api/v1/search' },
  });
  check(response, {
    'căutare 200': (r) => r.status === 200,
    'căutare are items': (r) => Array.isArray(r.json('items')),
  });
}
