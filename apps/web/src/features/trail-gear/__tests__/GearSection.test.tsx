import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import en from '../../../../../../packages/i18n/locales/en/gear.json';
import ro from '../../../../../../packages/i18n/locales/ro/gear.json';
import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { GearSection } from '../GearSection';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const api = (path: string) => `${API_URL}/api/v1${path}`;

const RECOMMENDATIONS = {
  items: [
    {
      item_key: 'headlamp',
      category: 'essential',
      reasons: [{ code: 'ends_after_sunset', params: { end: '17:30', sunset: '16:42' } }],
    },
    {
      item_key: 'water',
      category: 'essential',
      reasons: [{ code: 'duration_hours', params: { hours: 6 } }],
    },
    {
      item_key: 'microspikes',
      category: 'recommended',
      reasons: [{ code: 'possible_ice', params: {} }],
    },
    {
      item_key: 'leash',
      category: 'optional',
      reasons: [{ code: 'sheepdogs_and_park_rules', params: {} }],
    },
  ],
  inputs: { duration_s: 21600, max_ele_m: 2100, season: 'winter', forecast_available: true },
  rules_version: '2026-12',
};

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ gear: locale === 'ro' ? ro : en }}>
      <QueryClientProvider client={makeQueryClient()}>
        <GearSection trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function serve(body: JsonBodyType = RECOMMENDATIONS) {
  const requests: URL[] = [];
  server.use(
    http.get(api('/gear/recommendations'), ({ request }) => {
      requests.push(new URL(request.url));
      return HttpResponse.json(body);
    }),
  );
  return requests;
}

describe('GearSection', () => {
  it('arată grupurile și motivele traduse din coduri', async () => {
    serve();
    show();

    const essential = await screen.findByRole('region', { name: /Esențial/ });
    expect(
      within(essential).getByText(
        (_, el) =>
          el?.tagName === 'LI' &&
          el.textContent === 'Lanternă frontală — finalul estimat (17:30) e după apus (16:42)',
      ),
    ).toBeInTheDocument();
    expect(within(essential).getByText(/Apă/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Recomandat/ })).toHaveTextContent('Microcrampoane');
    expect(screen.getByRole('region', { name: /Opțional/ })).toHaveTextContent('Lesă');
    expect(screen.getByText(/sezon iarnă, durată estimată 6 h/)).toBeInTheDocument();
    expect(screen.queryByText(/Fără prognoză/)).toBeNull();
  });

  it('trimite traseul, data și opțiunile cu copii și câine', async () => {
    const requests = serve();
    show();
    await screen.findByRole('region', { name: /Esențial/ });
    expect(requests[0]?.searchParams.get('trail_slug')).toBe(FULL.slug);
    expect(requests[0]?.searchParams.get('date')).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Cu copii' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Cu câinele' }));
    await vi.waitFor(() => {
      const last = requests.at(-1);
      expect(last?.searchParams.get('with_kids')).toBe('true');
      expect(last?.searchParams.get('with_dog')).toBe('true');
    });
  });

  it('fără prognoză arată nota și motivul forecast_unavailable', async () => {
    serve({
      ...RECOMMENDATIONS,
      items: [
        {
          item_key: 'rain_jacket',
          category: 'essential',
          reasons: [{ code: 'forecast_unavailable', params: {} }],
        },
      ],
      inputs: { ...RECOMMENDATIONS.inputs, forecast_available: false },
    });
    show();
    expect(
      await screen.findByText('Fără prognoză: am presupus condiții de munte schimbătoare.', {
        selector: 'p, h3, div',
      }),
    ).toBeInTheDocument();
    expect(document.querySelector('[data-item="rain_jacket"]')).toHaveTextContent(
      'Geacă de ploaie — fără prognoză: am presupus condiții de munte schimbătoare',
    );
  });

  it('un cod necunoscut nu e inventat: apare ca atare', async () => {
    serve({
      ...RECOMMENDATIONS,
      items: [
        { item_key: 'mystery', category: 'optional', reasons: [{ code: 'new_rule', params: {} }] },
      ],
    });
    show();
    expect(await screen.findByText(/Echipament \(mystery\)/)).toBeInTheDocument();
    expect(screen.getByText(/Motiv din regulile de recomandare \(new_rule\)/)).toBeInTheDocument();
  });

  it('are traducere pentru fiecare item_key și reason.code din fixture, în ro și en', () => {
    for (const messages of [ro, en]) {
      for (const item of RECOMMENDATIONS.items) {
        expect(messages.items, item.item_key).toHaveProperty(item.item_key);
        for (const reason of item.reasons) {
          expect(messages.reasons, reason.code).toHaveProperty(reason.code);
        }
      }
      expect(messages.reasons).toHaveProperty('forecast_unavailable');
    }
  });

  it('afișează în engleză', async () => {
    serve();
    show('en');
    const essential = await screen.findByRole('region', { name: /Essential/ });
    expect(essential).toHaveTextContent(
      'Headlamp — the estimated finish (17:30) is after sunset (16:42)',
    );
  });

  it('arată eroarea și permite reîncercarea', async () => {
    server.use(
      http.get(api('/gear/recommendations'), () =>
        HttpResponse.json({ error: { code: 'internal', message: 'x' } }, { status: 500 }),
      ),
    );
    show();
    expect(await screen.findByText('Nu am putut încărca recomandările.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Încearcă din nou' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Creează listă de bagaj' })).toBeNull();
  });

  it('creează lista din recomandări', async () => {
    serve();
    let body: unknown;
    server.use(
      http.post(api('/gear/lists/from-recommendations'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          {
            id: 'l1',
            name: FULL.name,
            trail_id: FULL.id,
            plan_id: null,
            items: [],
            total_weight_g: null,
          },
          { status: 201 },
        );
      }),
    );
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Creează listă de bagaj' }));
    expect(await screen.findByText(/Lista „.*” a fost creată/)).toBeInTheDocument();
    expect(body).toMatchObject({ trail_slug: FULL.slug, name: FULL.name });
    expect(screen.getByRole('link', { name: 'Deschide listele de bagaj' })).toHaveAttribute(
      'href',
      '/gear',
    );
  });

  it('cere cont când utilizatorul nu e autentificat', async () => {
    serve();
    server.use(
      http.post(api('/gear/lists/from-recommendations'), () =>
        HttpResponse.json({ error: { code: 'unauthorized', message: 'x' } }, { status: 401 }),
      ),
    );
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Creează listă de bagaj' }));
    expect(await screen.findByText(/Intră în cont ca să creezi o listă/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Intră în cont' })).toHaveAttribute(
      'href',
      `/login?next=${encodeURIComponent(`/trails/${FULL.slug}`)}`,
    );
  });

  it('arată limita de liste', async () => {
    serve();
    server.use(
      http.post(api('/gear/lists/from-recommendations'), () =>
        HttpResponse.json({ error: { code: 'limit_reached', message: 'x' } }, { status: 422 }),
      ),
    );
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Creează listă de bagaj' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('numărul maxim de liste');
  });
});
