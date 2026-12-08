import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import activityTypes from '../../../../../../packages/i18n/locales/ro/activity-types.json';
import filters from '../../../../../../packages/i18n/locales/ro/explore-filters.json';
import search from '../../../../../../packages/i18n/locales/ro/search.json';
import { API_URL } from '@/lib/api';
import { server } from '@/test/server';

import { ActiveFiltersCount } from '../ActiveFiltersCount';
import { FiltersPanel } from '../FiltersPanel';

let current = new URLSearchParams();
const replace = vi.fn();

vi.mock('next/navigation', () => ({ useSearchParams: () => current }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/explore',
  useRouter: () => ({ replace }),
}));

// axe-core is not a direct dependency of the app; it comes with @axe-core/playwright.
const requireFromHere = createRequire(import.meta.url);
const axe = createRequire(requireFromHere.resolve('@axe-core/playwright'))('axe-core') as {
  run: (root: Element, options: object) => Promise<{ violations: { id: string; help: string }[] }>;
};

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const AREA = {
  type: 'area',
  id: '3f2b8c1e-5d4a-4b7e-9c10-1a2b3c4d5e6f',
  name: 'Munții Bucegi',
  category: 'massif',
  center: [25.4, 45.4],
};

function mount(onOpenChange = vi.fn()) {
  const view = render(
    <NextIntlClientProvider
      locale="ro"
      messages={{ 'explore-filters': filters, 'activity-types': activityTypes, search }}
    >
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ActiveFiltersCount />
        <FiltersPanel open onOpenChange={onOpenChange} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  return { ...view, onOpenChange };
}

const lastUrl = () => replace.mock.calls.at(-1)?.[0] as string;

beforeEach(() => {
  replace.mockClear();
  current = new URLSearchParams('bbox=25.3,45.3,25.6,45.5');
});
afterEach(() => vi.useRealTimers());

describe('FiltersPanel', () => {
  it('nu are încălcări axe și are grupuri etichetate', async () => {
    mount();
    const results = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    for (const name of ['Efort', 'Forma marcajului', 'Culoarea marcajului']) {
      expect(screen.getByRole('group', { name })).toBeInTheDocument();
    }
  });

  it('textul informativ despre dificultatea tehnică e afișat', () => {
    mount();
    expect(
      screen.getByText(
        'Scara T1–T6 vine din OpenStreetMap (sac_scale), unde e completată. Efortul e calculat din lungime și urcare.',
      ),
    ).toBeInTheDocument();
  });

  it('chips de efort: se pot bifa cu tastatura și scriu în URL, cu bbox păstrat', async () => {
    const user = userEvent.setup();
    mount();
    const chip = screen.getByRole('button', { name: 'solicitant' });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    chip.focus();
    await user.keyboard('{Enter}');
    expect(lastUrl()).toBe('/explore?bbox=25.3%2C45.3%2C25.6%2C45.5&effort=3');
  });

  it('restaurează starea din URL: chips apăsate, comutatoare și număr de filtre', () => {
    current = new URLSearchParams(
      'effort=1&effort=2&has_hut=true&marking_color=red&marking_shape=stripe&loop=true&sac_max=T3',
    );
    mount();
    expect(screen.getByRole('button', { name: 'ușor' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'mediu' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'solicitant' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('switch', { name: 'Cu cabană sau adăpost' })).toBeChecked();
    expect(screen.getByRole('button', { name: /roșu/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /bandă/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('radio', { name: 'Buclă' })).toBeChecked();
    // effort, hut, colour, shape, loop, technical difficulty
    expect(
      screen.getByRole('status', { name: '6 filtre active', hidden: true }),
    ).toBeInTheDocument();
  });

  it('un URL cu parametri invalizi se deschide fără eroare și fără filtre', () => {
    current = new URLSearchParams('effort=77&sort=aleator&area_id=1&sac_max=T9');
    mount();
    expect(screen.getByRole('button', { name: 'ușor' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('status', { name: /filtr/, hidden: true })).not.toBeInTheDocument();
  });

  it('Resetează golește filtrele și păstrează bbox', async () => {
    current = new URLSearchParams('bbox=25.3,45.3,25.6,45.5&effort=2&has_water=true');
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('button', { name: 'Resetează' }));
    expect(lastUrl()).toBe('/explore?bbox=25.3%2C45.3%2C25.6%2C45.5');
  });

  it('„Arată traseele” închide panoul', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = mount();
    await user.click(screen.getByRole('button', { name: 'Arată traseele' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('un comutator scrie parametrul, iar „include necunoscute” cere o dificultate aleasă', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('switch', { name: 'Cu izvor sau apă potabilă' }));
    expect(lastUrl()).toContain('has_water=true');
    expect(
      screen.getByRole('switch', { name: 'Include traseele cu grad necunoscut' }),
    ).toBeDisabled();
  });

  it('include_unknown=false din URL e restaurat', () => {
    current = new URLSearchParams('sac_max=T2&include_unknown=false');
    mount();
    const toggle = screen.getByRole('switch', { name: 'Include traseele cu grad necunoscut' });
    expect(toggle).toBeEnabled();
    expect(toggle).not.toBeChecked();
  });

  it('sliderul scrie în URL o singură dată, după pauză', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const user = userEvent.setup({
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
      delay: null,
    });
    mount();
    const thumb = screen.getByRole('slider', { name: 'Urcare maximă' });
    thumb.focus();
    await user.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}');
    expect(replace).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    expect(lastUrl()).toContain('ascent_max=2700');
  });

  it('sortarea după distanță apare doar când există `near`', () => {
    const { unmount } = mount();
    expect(screen.queryByText('Distanță față de mine')).not.toBeInTheDocument();
    unmount();
    current = new URLSearchParams('near=25.4,45.4');
    mount();
    expect(screen.getByRole('combobox', { name: 'Sortare' })).toBeInTheDocument();
  });

  it('zona: căutare cu types=area și alegerea scrie area_id', async () => {
    const seen: URL[] = [];
    server.use(
      http.get(`${API_URL}/api/v1/search`, ({ request }) => {
        seen.push(new URL(request.url));
        return HttpResponse.json({ items: [AREA] });
      }),
    );
    const user = userEvent.setup();
    mount();
    await user.type(screen.getByRole('combobox', { name: 'Zonă' }), 'buc');
    const list = await screen.findByRole('listbox', { name: 'Zone găsite' });
    // The list shows as soon as the query settles; the option only once the response is in.
    const option = await within(list).findByRole('option', { name: 'Munții Bucegi' });
    expect(seen.at(-1)?.searchParams.get('types')).toBe('area');
    await user.click(option);
    expect(lastUrl()).toContain(`area_id=${AREA.id}`);
  });

  it('zona din URL arată „Zonă aleasă” și se poate șterge', async () => {
    current = new URLSearchParams(`bbox=25.3,45.3,25.6,45.5&area_id=${AREA.id}`);
    const user = userEvent.setup();
    mount();
    expect(screen.getByText('Zonă aleasă')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Șterge zona' }));
    expect(lastUrl()).toBe('/explore?bbox=25.3%2C45.3%2C25.6%2C45.5');
  });
});
