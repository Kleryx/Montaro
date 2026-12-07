import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MapView } from '../MapView';
import { useMapClick, useMapHover } from '../useMapEvents';
import { type MapLayerInput, useMapLayer } from '../useMapLayer';
import { FakeMap } from './fakeMaplibre';
import { configHandler, renderMap } from './helpers';
import { server } from '@/test/server';

vi.mock('maplibre-gl', async () => {
  const { FakeMap: Map } = await import('./fakeMaplibre');
  return { Map, default: { Map } };
});
vi.mock('../webgl', () => ({ hasWebGL: () => true }));

const LAYERS: MapLayerInput[] = [
  { id: 'selected-fill', type: 'line', paint: { 'line-width': 6 } },
  { id: 'selected-label', type: 'symbol', layout: { 'text-field': ['get', 'name'] } },
];

function SelectedTrail({
  onClick,
  onHover,
}: {
  onClick?: () => void;
  onHover?: (on: boolean) => void;
}) {
  useMapLayer({
    id: 'selected',
    source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    layers: LAYERS,
    group: 'trails',
  });
  useMapClick(['selected-fill'], () => onClick?.());
  useMapHover(['selected-fill'], (event) => onHover?.(event !== null));
  return null;
}

async function loadedMap(): Promise<FakeMap> {
  await waitFor(() => expect(FakeMap.instances.length).toBeGreaterThan(0));
  const map = FakeMap.last;
  act(() => map.fire('style.load'));
  return map;
}

const ids = (map: FakeMap) => map.layers.map((layer) => layer.id);

beforeEach(() => {
  FakeMap.instances = [];
  document.documentElement.dataset.theme = 'light';
  server.use(configHandler());
});

afterEach(() => {
  delete document.documentElement.dataset.theme;
});

describe('useMapLayer', () => {
  it('adaugă sursa și straturile, cu grupul în metadata', async () => {
    renderMap(
      <MapView>
        <SelectedTrail />
      </MapView>,
    );
    const map = await loadedMap();
    await waitFor(() => expect(map.getSource('selected')).toBeDefined());
    expect(ids(map).slice(-2)).toEqual(['selected-fill', 'selected-label']);
    expect(map.getLayer('selected-fill')).toMatchObject({
      source: 'selected',
      metadata: { 'montaro:group': 'trails' },
    });
  });

  it('readaugă straturile după schimbarea temei', async () => {
    renderMap(
      <MapView>
        <SelectedTrail />
      </MapView>,
    );
    const map = await loadedMap();
    await waitFor(() => expect(map.getLayer('selected-fill')).toBeDefined());

    // The theme menu changes `data-theme` on <html>; the map loads the dark style from scratch.
    act(() => {
      document.documentElement.dataset.theme = 'dark';
    });
    await waitFor(() => expect(map.calls).toContainEqual(['setStyle', { diff: false }]));
    expect((map.styles.at(-1) as { name: string }).name).toBe('Montaro Outdoor (dark, ro)');
    expect(map.getLayer('selected-fill')).toBeUndefined();

    act(() => map.fire('style.load'));
    await waitFor(() => expect(map.getLayer('selected-fill')).toBeDefined());
    expect(map.getSource('selected')).toBeDefined();
    expect(ids(map).filter((id) => id.startsWith('selected'))).toEqual([
      'selected-fill',
      'selected-label',
    ]);
  });

  it('șterge sursa și straturile la demontare', async () => {
    function Toggle({ show }: { show: boolean }) {
      return <MapView>{show ? <SelectedTrail /> : <p>gol</p>}</MapView>;
    }
    const view = renderMap(<Toggle show />);
    const map = await loadedMap();
    await waitFor(() => expect(map.getLayer('selected-label')).toBeDefined());

    view.rerender(<Toggle show={false} />);
    await screen.findByText('gol');
    expect(map.getLayer('selected-fill')).toBeUndefined();
    expect(map.getLayer('selected-label')).toBeUndefined();
    expect(map.getSource('selected')).toBeUndefined();
  });
});

describe('useMapClick și useMapHover', () => {
  it('apelează handler-ele doar pentru straturile cerute', async () => {
    const onClick = vi.fn();
    const onHover = vi.fn();
    renderMap(
      <MapView>
        <SelectedTrail onClick={onClick} onHover={onHover} />
      </MapView>,
    );
    const map = await loadedMap();
    await waitFor(() => expect(map.getLayer('selected-fill')).toBeDefined());

    act(() => map.fire('click', {}, 'other-layer'));
    expect(onClick).not.toHaveBeenCalled();
    act(() => map.fire('click', {}, 'selected-fill'));
    expect(onClick).toHaveBeenCalledTimes(1);

    act(() => map.fire('mousemove', {}, 'selected-fill'));
    expect(onHover).toHaveBeenLastCalledWith(true);
    expect(map.canvas.style.cursor).toBe('pointer');
    act(() => map.fire('mouseleave', {}, 'selected-fill'));
    expect(onHover).toHaveBeenLastCalledWith(false);
    expect(map.canvas.style.cursor).toBe('');
  });

  it('useMap în afara MapView aruncă o eroare clară', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<SelectedTrail />)).toThrow('useMap() must be used inside <MapView>.');
    spy.mockRestore();
  });
});
