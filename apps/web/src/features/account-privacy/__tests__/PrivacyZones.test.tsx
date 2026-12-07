import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';

import en from '../../../../../../packages/i18n/locales/en/account-privacy.json';
import ro from '../../../../../../packages/i18n/locales/ro/account-privacy.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { parseCoordinate, validateZone } from '../form';
import { PrivacyZones } from '../PrivacyZones';

const api = `${API_URL}/api/v1/me/privacy-zones`;

function show(messages: typeof ro = ro, locale = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ 'account-privacy': messages }}>
      <QueryClientProvider client={makeQueryClient()}>
        <PrivacyZones />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

type Zone = { id: string; label: string; center: [number, number]; radius_m: number };

/** An in-memory stand-in for the zones endpoints. */
function zonesApi(initial: Zone[] = []) {
  const zones = [...initial];
  const posted: unknown[] = [];
  server.use(
    http.get(api, () => HttpResponse.json({ items: zones })),
    http.post(api, async ({ request }) => {
      const body = (await request.json()) as Omit<Zone, 'id'>;
      posted.push(body);
      const zone = { id: `z${zones.length + 1}`, ...body };
      zones.push(zone);
      return HttpResponse.json(zone, { status: 201 });
    }),
    http.delete(`${api}/:id`, ({ params }) => {
      const index = zones.findIndex((z) => z.id === params.id);
      if (index < 0) return new HttpResponse(null, { status: 404 });
      zones.splice(index, 1);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return { zones, posted };
}

const HOME: Zone = { id: 'z0', label: 'Acasă', center: [25.46, 45.4], radius_m: 500 };

async function fill(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.type(await screen.findByLabelText(ro.form.label), label);
  await user.type(screen.getByLabelText(ro.center.lat), '45,40');
  await user.type(screen.getByLabelText(ro.center.lon), '25.46');
}

afterEach(() => vi.unstubAllGlobals());

describe('zonele de confidențialitate', () => {
  it('arată textul despre partajare și lista goală', async () => {
    zonesApi();
    show();
    expect(screen.getByRole('heading', { level: 1, name: ro.title })).toBeInTheDocument();
    expect(screen.getByText(ro.intro)).toBeInTheDocument();
    expect(await screen.findByText(ro.list.emptyTitle)).toBeInTheDocument();
  });

  it('adaugă o zonă și o arată în listă', async () => {
    const { posted } = zonesApi();
    const user = userEvent.setup();
    show();
    await fill(user, 'Casa mea');
    await user.click(screen.getByRole('radio', { name: '1000 m' }));
    await user.click(screen.getByRole('button', { name: ro.form.add }));
    expect(await screen.findByText('Casa mea')).toBeInTheDocument();
    expect(posted).toEqual([{ label: 'Casa mea', center: [25.46, 45.4], radius_m: 1000 }]);
    expect(screen.getByLabelText(ro.form.label)).toHaveValue('');
  });

  it('șterge o zonă', async () => {
    const { zones } = zonesApi([HOME]);
    const user = userEvent.setup();
    show();
    const item = (await screen.findByText('Acasă')).closest('li');
    expect(item).not.toBeNull();
    await user.click(
      within(item as HTMLElement).getByRole('button', { name: 'Șterge zona Acasă' }),
    );
    expect(await screen.findByText(ro.list.emptyTitle)).toBeInTheDocument();
    expect(zones).toEqual([]);
  });

  it('nu trimite un formular nevalid și spune ce lipsește', async () => {
    const { posted } = zonesApi();
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('button', { name: ro.form.add }));
    expect(screen.getByText(ro.form.errors.labelRequired)).toBeInTheDocument();
    expect(screen.getByText(ro.form.errors.latInvalid)).toBeInTheDocument();
    expect(screen.getByText(ro.form.errors.lonInvalid)).toBeInTheDocument();
    expect(posted).toEqual([]);
  });

  it('arată limita de 5 zone și blochează adăugarea', async () => {
    zonesApi(Array.from({ length: 5 }, (_, i) => ({ ...HOME, id: `z${i}`, label: `Z${i}` })));
    show();
    expect(await screen.findByText(ro.list.full.replace('{max}', '5'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ro.form.add })).toBeDisabled();
  });

  it('arată eroarea serverului pentru limită, fără succes fals', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(api, () => HttpResponse.json({ items: [] })),
      http.post(api, () =>
        HttpResponse.json(
          { error: { code: 'privacy_zone_limit', message: 'limit', details: {} } },
          { status: 422 },
        ),
      ),
    );
    show();
    await fill(user, 'Cabana');
    await user.click(screen.getByRole('button', { name: ro.form.add }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ro.errors.privacy_zone_limit);
    expect(screen.queryByText('Cabana')).not.toBeInTheDocument();
  });

  it('arată eroarea când lista nu se încarcă', async () => {
    server.use(http.get(api, () => HttpResponse.json({ error: { code: 'x' } }, { status: 500 })));
    show();
    expect(await screen.findByText(ro.loadError, {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('completează centrul cu locația dispozitivului', async () => {
    zonesApi();
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: {
        getCurrentPosition: (ok: (p: unknown) => void) =>
          ok({ coords: { latitude: 45.4, longitude: 25.46 } }),
      },
    });
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('button', { name: ro.center.useMyLocation }));
    expect(screen.getByLabelText(ro.center.lat)).toHaveValue('45.40000');
    expect(screen.getByLabelText(ro.center.lon)).toHaveValue('25.46000');
  });

  it('spune când locația e refuzată', async () => {
    zonesApi();
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: {
        getCurrentPosition: (_ok: unknown, fail: (e: { code: number }) => void) =>
          fail({ code: 1 }),
      },
    });
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('button', { name: ro.center.useMyLocation }));
    expect(await screen.findByText(ro.center.denied)).toBeInTheDocument();
    expect(screen.getByLabelText(ro.center.lat)).toHaveValue('');
  });

  it('merge și în engleză', async () => {
    zonesApi([HOME]);
    show(en, 'en');
    expect(await screen.findByRole('button', { name: 'Delete zone Acasă' })).toBeInTheDocument();
    expect(screen.getByText(en.intro)).toBeInTheDocument();
  });
});

describe('validarea formularului', () => {
  it('parseCoordinate acceptă virgula și respinge restul', () => {
    expect(parseCoordinate('45,5', -90, 90)).toBe(45.5);
    expect(parseCoordinate(' -12.25 ', -90, 90)).toBe(-12.25);
    expect(parseCoordinate('91', -90, 90)).toBeNull();
    expect(parseCoordinate('', -90, 90)).toBeNull();
    expect(parseCoordinate('1e3', -90, 90)).toBeNull();
    expect(parseCoordinate('abc', -90, 90)).toBeNull();
  });

  it('validateZone verifică eticheta și coordonatele', () => {
    expect(validateZone({ label: 'Acasă', lat: '45', lon: '25' })).toEqual({});
    expect(validateZone({ label: ' ', lat: '95', lon: 'x' })).toEqual({
      label: 'labelRequired',
      lat: 'latInvalid',
      lon: 'lonInvalid',
    });
    expect(validateZone({ label: 'x'.repeat(41), lat: '1', lon: '1' }).label).toBe('labelTooLong');
  });
});
