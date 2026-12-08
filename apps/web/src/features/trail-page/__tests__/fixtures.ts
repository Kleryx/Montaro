import type { TrailDetail } from '../api';

export const FULL: TrailDetail = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'bucegi-cabana-exemplu',
  name: 'Poiana Izvoarelor – Cabana Exemplu',
  from_name: 'Poiana Izvoarelor',
  to_name: 'Cabana Exemplu',
  ref: null,
  activity: 'hiking',
  marking: { shape: 'stripe', color: 'red', raw: 'red:white:red_bar' },
  length_m: 9800,
  ascent_m: 1100,
  descent_m: 150,
  duration_s: 14400,
  effort: 3,
  sac_scale_max: 'T2',
  is_loop: false,
  start: { type: 'Point', coordinates: [25.45, 45.4] },
  bbox: [25.45, 45.4, 25.47, 45.42],
  areas: [{ id: 'a1', kind: 'massif', name: 'Munții Exemplu' }],
  status: 'active',
  description: 'Un traseu descris în OpenStreetMap.',
  website: null,
  operator: 'Asociația Exemplu',
  network: 'rwn',
  min_ele_m: 820,
  max_ele_m: 1960,
  duration_reverse_s: 9000,
  direction_confidence: 'high',
  osm_direction_reversed: false,
  gaps: { count: 0, length_m: 0 },
  geometry: {
    type: 'MultiLineString',
    coordinates: [
      [
        [25.45, 45.4],
        [25.46, 45.41],
      ],
    ],
  },
  pois: [
    {
      id: 'p2',
      category: 'peak',
      name: 'Vârful Exemplu',
      ele_m: 1960,
      distance_along_m: 9000,
      distance_from_trail_m: 10,
      geometry: { type: 'Point', coordinates: [25.46, 45.41] },
    },
    {
      id: 'p1',
      category: 'alpine_hut',
      name: 'Cabana Exemplu',
      ele_m: 1650,
      distance_along_m: 4200,
      distance_from_trail_m: 35,
      geometry: { type: 'Point', coordinates: [25.47, 45.42] },
    },
  ],
  stages: [],
  parent: null,
  source: {
    type: 'osm',
    osm_type: 'relation',
    osm_id: 123456,
    osm_url: 'https://www.openstreetmap.org/relation/123456',
    osm_timestamp: '2026-11-30T10:00:00Z',
    imported_at: '2026-12-07T03:10:00Z',
  },
  attribution: [
    '© OpenStreetMap contributors (ODbL)',
    'Copernicus DEM GLO-30: © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved',
  ],
  tags: { dog: 'leashed', wheelchair: null },
};

/** Everything that may be null is null. */
export const MINIMAL: TrailDetail = {
  ...FULL,
  slug: 'minim',
  name: 'Traseu minim',
  from_name: null,
  to_name: null,
  marking: null,
  length_m: null,
  ascent_m: null,
  descent_m: null,
  duration_s: null,
  effort: null,
  sac_scale_max: null,
  is_loop: null,
  start: null,
  bbox: null,
  areas: [],
  description: null,
  operator: null,
  network: null,
  min_ele_m: null,
  max_ele_m: null,
  duration_reverse_s: null,
  direction_confidence: 'unknown',
  geometry: null,
  pois: [],
  source: { ...FULL.source, osm_timestamp: null, imported_at: null },
  tags: {},
};

export const WITH_GAPS: TrailDetail = {
  ...FULL,
  slug: 'cu-goluri',
  gaps: { count: 2, length_m: 340 },
};

export const GENERATED_STAGE: TrailDetail = {
  ...FULL,
  slug: 'etapa-2',
  name: 'Etapa 2',
  parent: { slug: 'drumul-mare', name: 'Drumul Mare' },
  tags: { generated_stage: true },
};

export const PARENT: TrailDetail = {
  ...FULL,
  slug: 'drumul-mare',
  stages: [
    { slug: 'etapa-1', name: 'Prima', stage_number: 1, length_m: 21000 },
    { slug: 'etapa-2', name: 'A doua', stage_number: 2, length_m: null },
  ],
};
