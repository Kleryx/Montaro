import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import mapLayers from '../../../../../../packages/i18n/locales/ro/map-layers.json';
import en from '../../../../../../packages/i18n/locales/en/map-layers.json';
import { MapContext, type MapContextValue } from '@/features/map/MapContext';

import { MapLayers } from '../MapLayers';
import { LAYERS_STORAGE_KEY } from '../storage';
import { FakeStyleMap, layer } from './fakeStyleMap';

function mount(map: FakeStyleMap, locale: 'ro' | 'en' = 'ro', styleVersion = 1) {
  const value = { map, styleVersion, reducedMotion: true } as unknown as MapContextValue;
  const wrap = (children: ReactNode, version = styleVersion) => (
    <NextIntlClientProvider
      locale={locale}
      messages={{ common, 'map-layers': locale === 'ro' ? mapLayers : en }}
    >
      <MapContext.Provider value={{ ...value, styleVersion: version }}>
        {children}
      </MapContext.Provider>
    </NextIntlClientProvider>
  );
  const view = render(wrap(<MapLayers />));
  return { ...view, rerenderWithVersion: (v: number) => view.rerender(wrap(<MapLayers />, v)) };
}

const styleMap = () =>
  new FakeStyleMap([
    layer('background', 'basemap'),
    layer('trails-casing', 'trails'),
    layer('trails-line', 'trails'),
    layer('trail-labels', 'trail_labels'),
    layer('trailheads', 'trailheads'),
    layer('poi-symbols', 'pois'),
    layer('contour-lines', 'contours'),
  ]);

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function openPanel() {
  await userEvent.click(screen.getByRole('button', { name: 'Straturi' }));
  return screen.getByRole('dialog');
}

describe('layers panel', () => {
  it('hides every layer of the Trasee group and shows them again', async () => {
    const map = styleMap();
    mount(map);
    const panel = await openPanel();
    const trails = within(panel).getByRole('switch', { name: 'Trasee' });
    expect(trails).toBeChecked();

    await userEvent.click(trails);
    for (const id of ['trails-casing', 'trails-line', 'trail-labels', 'trailheads']) {
      expect(map.visibility(id)).toBe('none');
    }
    expect(map.visibility('poi-symbols')).not.toBe('none');
    expect(map.visibility('background')).toBeUndefined();

    await userEvent.click(trails);
    expect(map.visibility('trails-line')).toBe('visible');
  });

  it('lists only the groups that have layers in the style', async () => {
    mount(styleMap());
    const panel = await openPanel();
    expect(within(panel).getAllByRole('switch')).toHaveLength(3);
    expect(within(panel).getByRole('switch', { name: 'Trasee' })).toBeInTheDocument();
    expect(within(panel).getByRole('switch', { name: 'Puncte de interes' })).toBeInTheDocument();
    expect(within(panel).getByRole('switch', { name: 'Curbe de nivel' })).toBeInTheDocument();
    for (const absent of ['Relief', 'Alerte', 'Pericole raportate', 'Semnal mobil', 'Transport']) {
      expect(within(panel).queryByRole('switch', { name: absent })).not.toBeInTheDocument();
    }
  });

  it('saves the choices and applies them to a map loaded later', async () => {
    const first = mount(styleMap());
    const panel = await openPanel();
    await userEvent.click(within(panel).getByRole('switch', { name: 'Curbe de nivel' }));
    expect(JSON.parse(window.localStorage.getItem(LAYERS_STORAGE_KEY) ?? '{}')).toEqual({
      contours: false,
    });
    first.unmount();

    const map = styleMap();
    mount(map);
    expect(map.visibility('contour-lines')).toBe('none');
    expect(map.visibility('trails-line')).not.toBe('none');
    const second = await openPanel();
    expect(within(second).getByRole('switch', { name: 'Curbe de nivel' })).not.toBeChecked();
  });

  it('applies the choices again after the style reloads and to layers added later', async () => {
    window.localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify({ pois: false }));
    const map = styleMap();
    const view = mount(map);
    expect(map.visibility('poi-symbols')).toBe('none');

    // A theme change gives the map a fresh style.
    map.layers = map.layers.map((item) => ({ ...item, layout: {} }));
    view.rerenderWithVersion(2);
    expect(map.visibility('poi-symbols')).toBe('none');

    // A feature adds a layer of the hidden group.
    map.addLayer(layer('more-pois', 'pois'));
    expect(map.visibility('more-pois')).toBe('none');
  });

  it('works when localStorage is unavailable or holds garbage', async () => {
    window.localStorage.setItem(LAYERS_STORAGE_KEY, '{not json');
    const map = styleMap();
    mount(map);
    const panel = await openPanel();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    await userEvent.click(within(panel).getByRole('switch', { name: 'Trasee' }));
    expect(map.visibility('trails-line')).toBe('none');
  });

  it('shows the legend with every marking, every POI category and the parallel lines note', async () => {
    mount(styleMap());
    const panel = await openPanel();
    await userEvent.click(within(panel).getByRole('tab', { name: 'Legendă' }));

    const markings = within(within(panel).getByRole('region', { name: 'Marcaje' }));
    expect(markings.getAllByRole('listitem')).toHaveLength(17);
    for (const text of [
      'bandă roșie',
      'cruce albastră',
      'triunghi galben',
      'punct de altă culoare',
      'marcaj necunoscut',
    ]) {
      expect(markings.getByText(text)).toBeInTheDocument();
    }
    const poi = within(within(panel).getByRole('region', { name: 'Puncte de interes' }));
    expect(poi.getAllByRole('listitem')).toHaveLength(21);
    expect(poi.getByText('Vârf')).toBeInTheDocument();
    expect(poi.getByText('Cabană')).toBeInTheDocument();
    expect(
      within(panel).getByText('Liniile paralele arată trasee care împart aceeași potecă'),
    ).toBeInTheDocument();
  });

  it('shows the legend in English', async () => {
    mount(styleMap(), 'en');
    await userEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const panel = screen.getByRole('dialog');
    await userEvent.click(within(panel).getByRole('tab', { name: 'Legend' }));
    expect(within(panel).getByText('red stripe')).toBeInTheDocument();
    expect(
      within(panel).getByText('Parallel lines show trails that share the same path'),
    ).toBeInTheDocument();
  });

  it('is used with the keyboard and closed with Escape', async () => {
    mount(styleMap());
    const button = screen.getByRole('button', { name: 'Straturi' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    const panel = screen.getByRole('dialog');
    await userEvent.tab();
    await userEvent.keyboard('{Escape}');
    expect(panel).not.toBeInTheDocument();
  });
});
