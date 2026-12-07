import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement, ReactNode } from 'react';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import map from '../../../../../../packages/i18n/locales/ro/map.json';
import { API_URL } from '@/lib/api';

export const CONFIG = {
  data_version: '2026-12-01T00:00:00Z',
  tiles_base_url: 'https://tiles.test',
  sources: {
    basemap: 'https://tiles.test/basemap',
    trails: 'https://tiles.test/trails',
    trailheads: null,
    pois: null,
    contours: null,
    terrain: null,
    slope: null,
    alerts: null,
    hazards: null,
    signal: null,
  },
  sprite: null,
  glyphs: null,
  attribution: ['© OpenStreetMap contributors', '© OpenMapTiles'],
  max_bounds: [19.5, 43.3, 30.5, 48.6],
};

export const CONFIG_URL = `${API_URL}/api/v1/map/config`;

export const configHandler = (body: JsonBodyType = CONFIG) =>
  http.get(CONFIG_URL, () => HttpResponse.json(body));

export function renderMap(ui: ReactElement): RenderResult {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale="ro" messages={{ common, map }}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}
