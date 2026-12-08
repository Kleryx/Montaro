import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import en from '../../../../../../packages/i18n/locales/en/gear.json';
import ro from '../../../../../../packages/i18n/locales/ro/gear.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { GearPage } from '../GearPage';
import { parseWeight, validateInventory, EMPTY_FORM } from '../inventoryForm';
import { formatWeight } from '../reasons';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const api = (path: string) => `${API_URL}/api/v1${path}`;

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ gear: locale === 'ro' ? ro : en }}>
      <QueryClientProvider client={makeQueryClient()}>
        <GearPage />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

interface ListState {
  id: string;
  name: string;
  trail_id: string | null;
  plan_id: string | null;
  items: {
    id: string;
    name: string;
    checked: boolean;
    inventory_item_id: string | null;
    weight_g: number | null;
  }[];
  total_weight_g: number | null;
}

interface InventoryState {
  id: string;
  name: string;
  category: string;
  weight_g: number | null;
  notes: string;
  expires_on: string | null;
}

/** An in-memory API: what a request changes is what the next request reads. */
function serve(initial: { lists?: ListState[]; inventory?: InventoryState[] } = {}) {
  const state = {
    lists: initial.lists ?? [],
    inventory: initial.inventory ?? [],
    patches: [] as unknown[],
    nextId: 100,
  };
  server.use(
    http.get(api('/gear/lists'), () => HttpResponse.json({ items: state.lists })),
    http.post(api('/gear/lists'), async ({ request }) => {
      const { name } = (await request.json()) as { name: string };
      const list: ListState = {
        id: `l${state.nextId++}`,
        name,
        trail_id: null,
        plan_id: null,
        items: [],
        total_weight_g: null,
      };
      state.lists.push(list);
      return HttpResponse.json(list, { status: 201 });
    }),
    http.patch(api('/gear/lists/:id'), async ({ request, params }) => {
      const body = (await request.json()) as {
        items: Omit<ListState['items'][number], 'id'>[] & { id?: string }[];
      };
      state.patches.push(body);
      const list = state.lists.find((entry) => entry.id === params.id);
      if (!list)
        return HttpResponse.json({ error: { code: 'not_found', message: 'x' } }, { status: 404 });
      list.items = (body.items as Partial<ListState['items'][number]>[]).map((item, index) => ({
        id: item.id ?? `i${state.nextId++}-${index}`,
        name: item.name ?? '',
        checked: item.checked ?? false,
        inventory_item_id: item.inventory_item_id ?? null,
        weight_g: item.weight_g ?? null,
      }));
      const weights = list.items.map((item) => item.weight_g);
      list.total_weight_g = weights.some((w) => w !== null)
        ? weights.reduce<number>((sum, w) => sum + (w ?? 0), 0)
        : null;
      return HttpResponse.json(list);
    }),
    http.delete(api('/gear/lists/:id'), ({ params }) => {
      state.lists = state.lists.filter((entry) => entry.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(api('/gear/inventory'), () => HttpResponse.json({ items: state.inventory })),
    http.post(api('/gear/inventory'), async ({ request }) => {
      const body = (await request.json()) as Omit<InventoryState, 'id'>;
      const item = { id: `n${state.nextId++}`, ...body };
      state.inventory.push(item);
      return HttpResponse.json(item, { status: 201 });
    }),
    http.patch(api('/gear/inventory/:id'), async ({ request, params }) => {
      const body = (await request.json()) as Omit<InventoryState, 'id'>;
      const index = state.inventory.findIndex((entry) => entry.id === params.id);
      state.inventory[index] = { id: String(params.id), ...body };
      return HttpResponse.json(state.inventory[index]);
    }),
    http.delete(api('/gear/inventory/:id'), ({ params }) => {
      state.inventory = state.inventory.filter((entry) => entry.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return state;
}

const LIST: ListState = {
  id: 'l1',
  name: 'Omu, 14 iulie',
  trail_id: 't1',
  plan_id: null,
  items: [
    { id: 'i1', name: 'Apă', checked: false, inventory_item_id: null, weight_g: 1500 },
    {
      id: 'i2',
      name: 'Lanternă frontală',
      checked: false,
      inventory_item_id: 'n1',
      weight_g: null,
    },
  ],
  total_weight_g: 1500,
};

describe('Liste de bagaj', () => {
  it('bifarea trimite PATCH și rămâne bifată după reîncărcare', async () => {
    const state = serve({ lists: [structuredClone(LIST)] });
    const first = show();

    const water = await screen.findByRole('checkbox', { name: /Apă/ });
    expect(water).not.toBeChecked();
    await userEvent.click(water);

    await waitFor(() => expect(state.patches).toHaveLength(1));
    expect(state.patches[0]).toMatchObject({
      items: [
        { id: 'i1', name: 'Apă', checked: true },
        { id: 'i2', name: 'Lanternă frontală', checked: false },
      ],
    });
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /Apă/ })).toBeChecked());

    // Reload: a new page, a new cache.
    first.unmount();
    show();
    expect(await screen.findByRole('checkbox', { name: /Apă/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Lanternă/ })).not.toBeChecked();
    expect(screen.getByText('1 din 2 bifate', { exact: false })).toBeInTheDocument();
  });

  it('arată greutatea totală și „necunoscut” la itemii fără greutate', async () => {
    serve({ lists: [structuredClone(LIST)] });
    show();
    expect(await screen.findByText('Greutate totală: 1,5 kg')).toBeInTheDocument();
    const lamp = screen.getByRole('checkbox', { name: /Lanternă/ }).closest('li');
    expect(lamp).toHaveTextContent('Greutate: necunoscut');
  });

  it('greutatea totală necunoscută nu devine 0', async () => {
    serve({ lists: [{ ...structuredClone(LIST), items: [], total_weight_g: null }] });
    show();
    expect(await screen.findByText('Greutate totală: necunoscut')).toBeInTheDocument();
  });

  it('adaugă și șterge iteme', async () => {
    const state = serve({ lists: [structuredClone(LIST)] });
    show();
    await screen.findByRole('checkbox', { name: /Apă/ });

    await userEvent.type(screen.getByLabelText('Item nou'), 'Cremă solară');
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă în listă' }));
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: /Cremă solară/ })).toBeInTheDocument(),
    );
    expect(state.lists[0]?.items.map((item) => item.name)).toEqual([
      'Apă',
      'Lanternă frontală',
      'Cremă solară',
    ]);

    await userEvent.click(screen.getByRole('button', { name: 'Șterge itemul Apă' }));
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: /Apă/ })).toBeNull());
    expect(state.lists[0]?.items.map((item) => item.name)).toEqual([
      'Lanternă frontală',
      'Cremă solară',
    ]);
  });

  it('nu adaugă un item fără nume', async () => {
    const state = serve({ lists: [structuredClone(LIST)] });
    show();
    await screen.findByRole('checkbox', { name: /Apă/ });
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă în listă' }));
    expect(await screen.findByText(/Scrie numele itemului/)).toBeInTheDocument();
    expect(state.patches).toHaveLength(0);
  });

  it('o bifare eșuată se anulează și arată eroarea', async () => {
    serve({ lists: [structuredClone(LIST)] });
    server.use(
      http.patch(api('/gear/lists/:id'), () =>
        HttpResponse.json({ error: { code: 'internal', message: 'x' } }, { status: 500 }),
      ),
    );
    show();
    const water = await screen.findByRole('checkbox', { name: /Apă/ });
    await userEvent.click(water);
    expect(await screen.findByText(/Nu am putut salva modificarea/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /Apă/ })).not.toBeChecked());
  });

  it('creează o listă și o șterge cu confirmare', async () => {
    const state = serve();
    show();
    expect(await screen.findByText(/Nu ai nicio listă de bagaj/)).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Numele listei noi'), 'Weekend Bucegi');
    await userEvent.click(screen.getByRole('button', { name: 'Creează lista' }));
    expect(await screen.findByRole('article', { name: 'Weekend Bucegi' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Șterge lista' }));
    expect(state.lists).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Confirmă ștergerea' }));
    await waitFor(() => expect(state.lists).toHaveLength(0));
    expect(await screen.findByText(/Nu ai nicio listă de bagaj/)).toBeInTheDocument();
  });

  it('limita de liste arată un mesaj, nu un succes', async () => {
    serve();
    server.use(
      http.post(api('/gear/lists'), () =>
        HttpResponse.json({ error: { code: 'limit_reached', message: 'x' } }, { status: 422 }),
      ),
    );
    show();
    await userEvent.type(await screen.findByLabelText('Numele listei noi'), 'Una');
    await userEvent.click(screen.getByRole('button', { name: 'Creează lista' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('numărul maxim de liste');
  });

  it('fără cont cere autentificarea pentru liste și inventar', async () => {
    server.use(
      http.get(api('/gear/lists'), () =>
        HttpResponse.json({ error: { code: 'unauthorized', message: 'x' } }, { status: 401 }),
      ),
      http.get(api('/gear/inventory'), () =>
        HttpResponse.json({ error: { code: 'unauthorized', message: 'x' } }, { status: 401 }),
      ),
    );
    show();
    await waitFor(() =>
      expect(screen.getAllByRole('link', { name: 'Intră în cont' })).toHaveLength(2),
    );
    const links = screen.getAllByRole('link', { name: 'Intră în cont' });
    expect(links[0]).toHaveAttribute('href', '/login?next=/gear');
  });

  it('se afișează în engleză', async () => {
    serve({ lists: [structuredClone(LIST)] });
    show('en');
    expect(await screen.findByText('Total weight: 1.5 kg')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print the list' })).toBeInTheDocument();
  });
});

describe('Inventar', () => {
  const ITEM: InventoryState = {
    id: 'n1',
    name: 'Lanternă frontală',
    category: 'safety',
    weight_g: 90,
    notes: 'baterii noi',
    expires_on: null,
  };

  it('adaugă un item cu categorie, greutate și data expirării', async () => {
    const state = serve();
    show();
    expect(await screen.findByText(/Inventarul e gol/)).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Nume'), 'Trusă de prim ajutor');
    await userEvent.selectOptions(screen.getByLabelText('Categorie'), 'safety');
    await userEvent.type(screen.getByLabelText('Greutate (g, opțional)'), '350');
    await userEvent.type(screen.getByLabelText('Note (opțional)'), 'completată în martie');
    await userEvent.type(screen.getByLabelText('Data expirării (opțional)'), '2027-03-15');
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă' }));

    const card = await screen.findByRole('article', { name: 'Trusă de prim ajutor' });
    expect(state.inventory[0]).toMatchObject({
      name: 'Trusă de prim ajutor',
      category: 'safety',
      weight_g: 350,
      notes: 'completată în martie',
      expires_on: '2027-03-15',
    });
    expect(card).toHaveTextContent('Siguranță personală');
    expect(card).toHaveTextContent('Greutate: 350 g');
    expect(card).toHaveTextContent('Expiră la: 15 martie 2027');
  });

  it('arată „necunoscut” pentru greutatea lipsă și fără dată de expirare', async () => {
    serve({ inventory: [{ ...ITEM, weight_g: null }] });
    show();
    const card = await screen.findByRole('article', { name: 'Lanternă frontală' });
    expect(card).toHaveTextContent('Greutate: necunoscut');
    expect(card).toHaveTextContent('Fără dată de expirare');
  });

  it('editează un item', async () => {
    const state = serve({ inventory: [{ ...ITEM }] });
    show();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Editează Lanternă frontală' }),
    );
    expect(screen.getByRole('heading', { name: 'Editează itemul' })).toBeInTheDocument();
    const name = screen.getByLabelText('Nume');
    expect(name).toHaveValue('Lanternă frontală');
    await userEvent.clear(name);
    await userEvent.type(name, 'Lanternă de cap');
    await userEvent.clear(screen.getByLabelText('Greutate (g, opțional)'));
    await userEvent.click(screen.getByRole('button', { name: 'Salvează' }));

    expect(await screen.findByRole('article', { name: 'Lanternă de cap' })).toHaveTextContent(
      'Greutate: necunoscut',
    );
    expect(state.inventory[0]).toMatchObject({ name: 'Lanternă de cap', weight_g: null });
    expect(screen.getByRole('heading', { name: 'Adaugă în inventar' })).toBeInTheDocument();
  });

  it('șterge un item', async () => {
    const state = serve({ inventory: [{ ...ITEM }] });
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Șterge Lanternă frontală' }));
    await waitFor(() => expect(state.inventory).toHaveLength(0));
    expect(await screen.findByText(/Inventarul e gol/)).toBeInTheDocument();
  });

  it('validează numele și greutatea înainte de trimitere', async () => {
    const state = serve();
    show();
    await screen.findByText(/Inventarul e gol/);
    await userEvent.type(screen.getByLabelText('Greutate (g, opțional)'), '60000');
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă' }));
    expect(await screen.findByText(/Scrie un nume de 1 până la 80/)).toBeInTheDocument();
    expect(screen.getByText(/între 0 și 50.000 g/)).toBeInTheDocument();
    expect(state.inventory).toHaveLength(0);
  });

  it('limita inventarului arată un mesaj', async () => {
    serve();
    server.use(
      http.post(api('/gear/inventory'), () =>
        HttpResponse.json({ error: { code: 'limit_reached', message: 'x' } }, { status: 422 }),
      ),
    );
    show();
    await userEvent.type(await screen.findByLabelText('Nume'), 'Ceva');
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert.parentElement as HTMLElement).getByRole('alert')).toHaveTextContent(
      'numărul maxim de iteme din inventar',
    );
  });
});

describe('ajutoare', () => {
  it('parseWeight acceptă doar numere întregi între 0 și 50.000', () => {
    expect(parseWeight('')).toBeNull();
    expect(parseWeight(' 350 ')).toBe(350);
    expect(parseWeight('0')).toBe(0);
    expect(parseWeight('50000')).toBe(50000);
    expect(parseWeight('50001')).toBeNaN();
    expect(parseWeight('1,5')).toBeNaN();
    expect(parseWeight('-3')).toBeNaN();
  });

  it('validateInventory verifică numele, greutatea și notele', () => {
    expect(validateInventory({ ...EMPTY_FORM, name: 'Cort' })).toEqual({});
    expect(validateInventory({ ...EMPTY_FORM, name: '  ' })).toEqual({ name: 'name' });
    expect(validateInventory({ ...EMPTY_FORM, name: 'x'.repeat(81) })).toEqual({ name: 'name' });
    expect(validateInventory({ ...EMPTY_FORM, name: 'a', notes: 'n'.repeat(501) })).toEqual({
      notes: 'notes',
    });
  });

  it('formatWeight: null e „necunoscut”, nu 0', () => {
    const t = Object.assign((key: string) => (key === 'unknown' ? 'necunoscut' : key), {
      has: () => true,
    });
    const num = (value: number) => String(value);
    expect(formatWeight(t, null, num)).toBe('necunoscut');
    expect(formatWeight(t, undefined, num)).toBe('necunoscut');
  });
});
