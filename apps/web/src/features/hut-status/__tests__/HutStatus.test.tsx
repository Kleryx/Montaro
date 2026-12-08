import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { daysSince } from '../api';
import { HutStatusSection } from '../HutStatusSection';

const api = (path: string) => `${API_URL}/api/v1${path}`;
const NOTICE = 'Starea e declarată de cabană. Confirmă direct înainte de plecare.';

function place(category: string) {
  return {
    id: 'p1',
    category,
    name: 'Cabana Omu',
    ele_m: 2505,
    geometry: { type: 'Point', coordinates: [25.4567, 45.4458] },
    facts: {
      opening_hours: null,
      website: null,
      phone: null,
      capacity: null,
      drinking_water: null,
    },
    areas: [],
    trails: [],
    source: { osm_type: 'node', osm_id: 1, osm_url: 'https://www.openstreetmap.org/node/1' },
  };
}

function ago(days: number): string {
  return new Date(Date.now() - days * 86_400_000 - 60_000).toISOString();
}

const DECLARED = {
  status: 'open',
  water: 'available',
  note: 'Deschis până în octombrie.',
  note_ro: 'Deschis până în octombrie.',
  note_en: 'Open until October.',
  updated_at: ago(3),
  stale: false,
};

function me(roles: { role: string; scope: { type: string; id: string } | null }[]) {
  return {
    id: 'u1',
    email: 'ana@exemplu.ro',
    email_verified: true,
    display_name: 'Ana',
    locale: 'ro',
    roles,
    created_at: '2026-01-01T00:00:00Z',
    deletion_scheduled_at: null,
    totp_enabled: false,
  };
}

function serve(options: {
  category?: string;
  status?: object;
  roles?: Parameters<typeof me>[0] | null;
}) {
  server.use(
    http.get(api('/pois/p1'), () => HttpResponse.json(place(options.category ?? 'alpine_hut'))),
    http.get(api('/pois/p1/hut-status'), () => HttpResponse.json(options.status ?? DECLARED)),
    http.get(api('/auth/me'), () =>
      options.roles
        ? HttpResponse.json(me(options.roles))
        : HttpResponse.json(
            { error: { code: 'unauthorized', message: 'No session.' } },
            { status: 401 },
          ),
    ),
  );
}

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <HutStatusSection placeId="p1" />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('HutStatusSection', () => {
  it('afișează starea, apa, nota și vârsta declarației, fără formular pentru vizitatori', async () => {
    serve({});
    show();
    expect(await screen.findByRole('heading', { level: 2, name: 'Starea cabanei' })).toBeVisible();
    expect(screen.getByText(NOTICE)).toBeVisible();
    expect(await screen.findByText('Deschisă')).toBeVisible();
    expect(screen.getByText('Apă disponibilă')).toBeVisible();
    expect(screen.getByText('Deschis până în octombrie.')).toBeVisible();
    expect(screen.getByText('Actualizat de cabană acum 3 zile')).toBeVisible();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvează' })).not.toBeInTheDocument();
  });

  it('arată „Necunoscut” și mesajul când declarația e veche', async () => {
    serve({
      status: {
        status: 'unknown',
        water: 'unknown',
        note: null,
        updated_at: ago(20),
        stale: true,
      },
    });
    show();
    expect(await screen.findByText(/mai veche de 14 zile/)).toBeVisible();
    expect(screen.getAllByText('Necunoscut')).toHaveLength(2);
    expect(screen.queryByText('Deschisă')).not.toBeInTheDocument();
  });

  it('arată „necunoscut” când cabana nu a declarat nimic', async () => {
    serve({
      status: { status: 'unknown', water: 'unknown', note: null, updated_at: null, stale: false },
    });
    show();
    expect(await screen.findByText('Cabana nu a declarat încă starea.')).toBeVisible();
  });

  it('afișează textele în engleză', async () => {
    serve({});
    show('en');
    expect(await screen.findByText('Open')).toBeVisible();
    expect(screen.getByText('Updated by the hut 3 days ago')).toBeVisible();
  });

  it('nu afișează nimic pentru un loc care nu e cabană', async () => {
    serve({ category: 'peak' });
    const { container } = show();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(container).toBeEmptyDOMElement();
  });

  it('arată formularul cabanierului și trimite starea', async () => {
    serve({ roles: [{ role: 'hut_keeper', scope: { type: 'poi', id: 'p1' } }] });
    let sent: unknown;
    server.use(
      http.put(api('/pois/p1/hut-status'), async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ ...DECLARED, status: 'closed', updated_at: ago(0) });
      }),
    );
    show();
    const user = userEvent.setup();
    await screen.findByRole('heading', { level: 3, name: 'Actualizează starea cabanei' });
    await user.click(screen.getByRole('radio', { name: 'Închisă' }));
    await user.click(screen.getByRole('button', { name: 'Salvează' }));
    expect(await screen.findByText('Starea a fost salvată.')).toBeVisible();
    expect(sent).toMatchObject({ status: 'closed', water: 'available' });
    expect(await screen.findByText('Închisă', { selector: 'dd *, dd' })).toBeVisible();
  });

  it('nu arată formularul cabanierului altei cabane', async () => {
    serve({ roles: [{ role: 'hut_keeper', scope: { type: 'poi', id: 'altul' } }] });
    show();
    await screen.findByText('Deschisă');
    expect(screen.queryByRole('button', { name: 'Salvează' })).not.toBeInTheDocument();
  });

  it('arată eroarea când salvarea eșuează', async () => {
    serve({ roles: [{ role: 'admin', scope: null }] });
    server.use(
      http.put(api('/pois/p1/hut-status'), () =>
        HttpResponse.json({ error: { code: 'internal_error', message: 'x' } }, { status: 500 }),
      ),
    );
    show();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Salvează' }));
    expect(
      await screen.findByText('Starea nu a putut fi salvată. Încearcă din nou.'),
    ).toBeVisible();
    expect(screen.queryByText('Starea a fost salvată.')).not.toBeInTheDocument();
  });
});

describe('daysSince', () => {
  it('numără zilele întregi', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    expect(daysSince('2026-12-05T11:00:00Z', now)).toBe(3);
    expect(daysSince('2026-12-09T00:00:00Z', now)).toBe(0);
  });
});
