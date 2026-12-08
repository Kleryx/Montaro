import type { Alert } from '../api';

export function makeAlert(id: string, over: Partial<Alert> = {}): Alert {
  return {
    id,
    type: 'closure',
    severity: 'info',
    title: { ro: `Titlu ${id}`, en: `Title ${id}` },
    body: { ro: `Text ${id}`, en: `Body ${id}` },
    source: { name: 'Parcul Național', url: 'https://parc.example.ro/alerta' },
    published_at: '2026-11-01T10:00:00Z',
    valid_from: '2026-11-01T10:00:00Z',
    valid_until: null,
    geometry: { type: 'Point', coordinates: [25.45, 45.4] },
    trail_ids: [],
    area_ids: [],
    recurrence: null,
    updated_at: '2026-11-01T10:00:00Z',
    ...over,
  };
}
