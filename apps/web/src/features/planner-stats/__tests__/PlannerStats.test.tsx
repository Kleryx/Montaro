import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RouteResponse } from '@/features/planner/api';
import { resetPlanner, usePlannerStore } from '@/features/planner/store';
import { loadMessages } from '@/i18n/messages';

import { usePlannerCursor } from '../cursor';
import { PlannerStats } from '../PlannerStats';
import { PlannerStatsMarker } from '../PlannerStatsMarker';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

// The chart has its own tests: here a button stands for moving its cursor.
vi.mock('@/features/elevation-profile', () => ({
  ElevationProfile: ({
    distances,
    elevations,
    onCursorChange,
  }: {
    distances: number[];
    elevations: (number | null)[];
    onCursorChange: (distance: number | null) => void;
  }) => (
    <div
      data-testid="profile"
      data-points={distances.length}
      data-elevations={elevations.join(',')}
    >
      <button onClick={() => onCursorChange(distances[1] as number)}>cursor</button>
      <button onClick={() => onCursorChange(null)}>fără cursor</button>
    </div>
  ),
}));

const map = vi.hoisted(() => ({
  setData: vi.fn(),
  layer: undefined as undefined | { id: string; layers: { id: string }[] },
}));
vi.mock('@/features/map', () => ({
  useMap: () => ({ map: { getSource: () => ({ setData: map.setData }) }, styleVersion: 1 }),
  useMapLayer: (options: { id: string; layers: { id: string }[] }) => {
    map.layer = options;
  },
}));

const ROUTE: RouteResponse = {
  geometry: {
    type: 'LineString',
    coordinates: [
      [25.4, 45.4, 1200],
      [25.41, 45.41, 1300],
      [25.42, 45.4, 1250],
      [25.43, 45.39, 1400],
    ],
  },
  waypoints_snapped: [],
  stats: {
    length_m: 4078,
    ascent_m: 310,
    descent_m: 20,
    duration_s: 5400,
    min_ele_m: 1200,
    max_ele_m: 1400,
  },
  legs: [],
  surfaces: [
    { type: 'paved', length_m: 1000 },
    { type: 'path', length_m: 3000 },
  ],
  sac_scale: [
    { value: 'T1', length_m: 2039 },
    { value: 'T2', length_m: 2039 },
  ],
  trails_used: [
    {
      slug: 'poiana-cabana',
      name: 'Poiana – Cabana',
      marking: { shape: 'stripe', color: 'red' },
      length_m: 2500,
    },
    {
      slug: 'fara-nume',
      name: null,
      marking: { shape: 'unknown', color: 'unknown' },
      length_m: 800,
    },
  ],
  attribution: [],
};

const UNKNOWN: RouteResponse = {
  ...ROUTE,
  geometry: {
    type: 'LineString',
    coordinates: ROUTE.geometry.coordinates.map(([a, b]) => [a, b]) as number[][],
  },
  stats: {
    length_m: 4078,
    ascent_m: null,
    descent_m: null,
    duration_s: null,
    min_ele_m: null,
    max_ele_m: null,
  },
  surfaces: [],
  sac_scale: [],
  trails_used: [],
};

function renderStats(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <PlannerStats />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  resetPlanner();
  usePlannerCursor.setState({ position: null });
  map.setData.mockClear();
});

describe('PlannerStats', () => {
  it('fără rută cere cel puțin două puncte', () => {
    renderStats();
    expect(screen.getByText('Adaugă cel puțin două puncte pe hartă.')).toBeInTheDocument();
  });

  it('arată statisticile, barele cu text și procente și traseele folosite', () => {
    usePlannerStore.setState({ route: ROUTE });
    renderStats();
    expect(screen.getByText('Lungime').nextSibling).toHaveTextContent('4,1');
    expect(screen.getByText('Urcare').nextSibling).toHaveTextContent('310');
    expect(screen.getByText('Coborâre').nextSibling).toHaveTextContent('20');
    expect(screen.getByText('Durată estimată').nextSibling).toHaveTextContent('1 h 30 min');
    expect(screen.getByText('Altitudine minimă').nextSibling).toHaveTextContent('1.200');
    expect(screen.getByText('Altitudine maximă').nextSibling).toHaveTextContent('1.400');
    expect(screen.getByText(/Pavată: 1,0 km \(\s*25%\)/)).toBeInTheDocument();
    expect(screen.getByText(/Potecă: 3,0 km \(\s*75%\)/)).toBeInTheDocument();
    expect(screen.getByText(/T1: 2,0 km \(\s*50%\)/)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Poiana – Cabana' });
    expect(link).toHaveAttribute('href', '/trails/poiana-cabana');
    expect(screen.getByText('2,5 km folosiți')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Traseu fără nume' })).toBeInTheDocument();
  });

  it('valorile null apar ca „necunoscut”, nu ca 0', () => {
    usePlannerStore.setState({ route: UNKNOWN });
    renderStats();
    // 5 tiles (ascent, descent, duration, min, max) and the two bar groups
    expect(screen.getAllByText('necunoscut')).toHaveLength(7);
    expect(screen.getByTestId('profile').dataset.elevations).toBe(',,,');
  });

  it('în engleză folosește aceleași date', () => {
    usePlannerStore.setState({ route: ROUTE });
    renderStats('en');
    expect(screen.getByText('Length')).toBeInTheDocument();
    expect(screen.getByText(/Paved: 1\.0 km \(\s*25%\)/)).toBeInTheDocument();
    expect(screen.getByText('2.5 km used')).toBeInTheDocument();
  });

  it('profilul primește distanțele cumulate și altitudinile din coordonatele 3D', () => {
    usePlannerStore.setState({ route: ROUTE });
    renderStats();
    const profile = screen.getByTestId('profile');
    expect(profile.dataset.points).toBe('4');
    expect(profile.dataset.elevations).toBe('1200,1300,1250,1400');
  });

  it('cursorul profilului mută marcatorul de pe hartă', async () => {
    usePlannerStore.setState({ route: ROUTE });
    renderStats();
    await userEvent.click(screen.getByRole('button', { name: 'cursor' }));
    const position = usePlannerCursor.getState().position;
    expect(position?.[0]).toBeCloseTo(25.41, 5);
    expect(position?.[1]).toBeCloseTo(45.41, 5);
    await userEvent.click(screen.getByRole('button', { name: 'fără cursor' }));
    expect(usePlannerCursor.getState().position).toBeNull();
  });
});

describe('PlannerStatsMarker', () => {
  it('adaugă stratul și scrie poziția cursorului în sursa hărții', () => {
    render(<PlannerStatsMarker />);
    expect(map.layer?.layers[0]?.id).toBe('planner-stats-cursor-circle');
    expect(map.setData).toHaveBeenLastCalledWith({ type: 'FeatureCollection', features: [] });
    act(() => usePlannerCursor.getState().set([25.41, 45.41]));
    expect(map.setData).toHaveBeenLastCalledWith({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [25.41, 45.41] },
        },
      ],
    });
  });
});
