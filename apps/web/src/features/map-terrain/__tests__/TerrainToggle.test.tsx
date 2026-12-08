import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import map from '../../../../../../packages/i18n/locales/ro/map.json';
import mapTerrain from '../../../../../../packages/i18n/locales/ro/map-terrain.json';
import { CONFIG, configHandler } from '../../map/__tests__/helpers';
import { MapContext } from '../../map/MapContext';
import { TERRAIN_STORAGE_KEY } from '../storage';
import { TerrainToggle } from '../TerrainToggle';
import { server } from '@/test/server';

function fakeMap() {
  return { setTerrain: vi.fn(), easeTo: vi.fn() };
}

function renderToggle(options: { reducedMotion?: boolean; styleVersion?: number } = {}) {
  const instance = fakeMap();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (styleVersion: number) => (
    <NextIntlClientProvider locale="ro" messages={{ common, map, 'map-terrain': mapTerrain }}>
      <QueryClientProvider client={client}>
        <MapContext.Provider
          value={{
            map: instance as unknown as MapLibreMap,
            styleVersion,
            reducedMotion: options.reducedMotion ?? false,
          }}
        >
          <TerrainToggle />
        </MapContext.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
  const view = render(tree(options.styleVersion ?? 1));
  return { instance, rerender: (version: number) => view.rerender(tree(version)) };
}

const WITH_TERRAIN = {
  ...CONFIG,
  sources: { ...CONFIG.sources, terrain: 'https://tiles.test/terrain' },
};

describe('TerrainToggle', () => {
  beforeEach(() => {
    window.localStorage.clear();
    server.use(configHandler(WITH_TERRAIN));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('pornește 3D cu setTerrain și înclinare de 60°, apoi revine la 2D', async () => {
    const user = userEvent.setup();
    const { instance } = renderToggle();
    const button = await screen.findByRole('button', { name: 'Relief 3D' });
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(instance.setTerrain).not.toHaveBeenCalled();

    await user.click(button);
    expect(instance.setTerrain).toHaveBeenLastCalledWith({ source: 'terrain', exaggeration: 1.3 });
    expect(instance.easeTo).toHaveBeenLastCalledWith({ pitch: 60, animate: true });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(window.localStorage.getItem(TERRAIN_STORAGE_KEY)).toBe('1');

    await user.click(button);
    expect(instance.setTerrain).toHaveBeenLastCalledWith(null);
    expect(instance.easeTo).toHaveBeenLastCalledWith({ pitch: 0, animate: true });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(window.localStorage.getItem(TERRAIN_STORAGE_KEY)).toBeNull();
  });

  it('cu prefers-reduced-motion trecerea e instantanee', async () => {
    const user = userEvent.setup();
    const { instance } = renderToggle({ reducedMotion: true });
    const button = await screen.findByRole('button', { name: 'Relief 3D' });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await user.click(button);
    expect(instance.easeTo).toHaveBeenNthCalledWith(1, { pitch: 60, animate: false });
    expect(instance.easeTo).toHaveBeenNthCalledWith(2, { pitch: 0, animate: false });
  });

  it('fără sursa terrain butonul e dezactivat și arată explicația', async () => {
    server.use(configHandler(CONFIG));
    const { instance } = renderToggle();
    const note = await screen.findByText('Relieful 3D nu e disponibil acum');
    const button = screen.getByRole('button', { name: 'Relief 3D' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-describedby', note.id);
    expect(instance.setTerrain).not.toHaveBeenCalled();
  });

  it('păstrează preferința după reîncărcare', async () => {
    window.localStorage.setItem(TERRAIN_STORAGE_KEY, '1');
    const { instance } = renderToggle();
    const button = await screen.findByRole('button', { name: 'Relief 3D' });
    await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'true'));
    expect(instance.setTerrain).toHaveBeenCalledWith({ source: 'terrain', exaggeration: 1.3 });
    expect(instance.easeTo).toHaveBeenCalledWith({ pitch: 60, animate: false });
  });

  it('reaplică terenul după un stil nou (temă sau limbă)', async () => {
    window.localStorage.setItem(TERRAIN_STORAGE_KEY, '1');
    const { instance, rerender } = renderToggle();
    await waitFor(() => expect(instance.setTerrain).toHaveBeenCalledTimes(1));
    rerender(2);
    expect(instance.setTerrain).toHaveBeenCalledTimes(2);
    expect(instance.easeTo).toHaveBeenCalledTimes(1);
  });

  it('merge cu tastatura și rămâne funcțional dacă localStorage e blocat', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const user = userEvent.setup();
    const { instance } = renderToggle();
    const button = await screen.findByRole('button', { name: 'Relief 3D' });
    await waitFor(() => expect(button).toBeEnabled());
    await user.tab();
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(instance.setTerrain).toHaveBeenLastCalledWith({ source: 'terrain', exaggeration: 1.3 });
    expect(button).toHaveAttribute('aria-pressed', 'true');
  });
});
