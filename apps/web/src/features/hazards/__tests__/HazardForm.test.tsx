import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { HazardForm } from '../HazardForm';

const URL_CREATE = `${API_URL}/api/v1/hazards`;

function renderForm(props: Parameters<typeof HazardForm>[0] = {}) {
  return render(
    <NextIntlClientProvider locale="ro" messages={loadMessages('ro')}>
      <QueryClientProvider client={makeQueryClient()}>
        <HazardForm {...props} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const saved = {
  id: 'h-9',
  type: 'bear',
  geometry: { type: 'Point', coordinates: [25.46, 45.41] },
  observed_at: new Date().toISOString(),
  expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  text: 'Urs',
  author: { id: 'u-1', display_name: 'Ana' },
  confirmations: 0,
  status: 'visible',
};

async function fill(text = 'Urs văzut lângă pârâu.') {
  await userEvent.click(screen.getByRole('radio', { name: /Urs/ }));
  await userEvent.type(screen.getByLabelText('Latitudine'), '45.41');
  await userEvent.type(screen.getByLabelText('Longitudine'), '25.46');
  await userEvent.type(screen.getByLabelText('Ce ai observat'), text);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HazardForm', () => {
  it('validează câmpurile și nu trimite nimic cât timp lipsesc', async () => {
    let called = false;
    server.use(
      http.post(URL_CREATE, () => {
        called = true;
        return HttpResponse.json(saved, { status: 201 });
      }),
    );
    renderForm();
    await userEvent.click(screen.getByRole('button', { name: 'Trimite raportul' }));
    expect(screen.getByText('Alege tipul pericolului.')).toBeInTheDocument();
    expect(screen.getByText(/Alege locația/)).toBeInTheDocument();
    expect(screen.getByText(/Scrie ce ai observat/)).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('respinge o locație din afara României și o oră din viitor', async () => {
    renderForm();
    await userEvent.click(screen.getByRole('radio', { name: /Urs/ }));
    await userEvent.type(screen.getByLabelText('Latitudine'), '10');
    await userEvent.type(screen.getByLabelText('Longitudine'), '10');
    await userEvent.type(screen.getByLabelText('Ce ai observat'), 'x');
    const when = screen.getByLabelText('Când ai observat');
    await userEvent.clear(when);
    await userEvent.type(when, '2099-01-01T10:00');
    await userEvent.click(screen.getByRole('button', { name: 'Trimite raportul' }));
    expect(screen.getByText('Locația trebuie să fie în România.')).toBeInTheDocument();
    expect(screen.getByText('Alege o oră din ultimele 7 zile, nu din viitor.')).toBeInTheDocument();
  });

  it('trimite cererea corectă și anunță succesul', async () => {
    let body: Record<string, unknown> | null = null;
    server.use(
      http.post(URL_CREATE, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(saved, { status: 201 });
      }),
    );
    const onSubmitted = vi.fn();
    renderForm({ onSubmitted });
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Trimite raportul' }));
    expect(await screen.findByText(/Raportul a fost trimis/)).toBeInTheDocument();
    expect(onSubmitted).toHaveBeenCalledTimes(1);
    expect(body).toMatchObject({
      type: 'bear',
      geometry: { type: 'Point', coordinates: [25.46, 45.41] },
      text: 'Urs văzut lângă pârâu.',
      photo_ids: [],
    });
    const observed = Date.parse((body as unknown as { observed_at: string }).observed_at);
    expect(observed).toBeLessThanOrEqual(Date.now());
    expect(observed).toBeGreaterThan(Date.now() - 60 * 60 * 1000);
  });

  it.each([
    [403, 'email_not_verified', 'Verifică mai întâi adresa de e-mail, apoi poți raporta.'],
    [403, 'forbidden', 'Nu ai voie să trimiți acest raport.'],
    [429, 'rate_limited', 'Ai atins limita de 5 rapoarte pe zi. Încearcă mâine.'],
    [401, 'unauthorized', 'Autentifică-te ca să raportezi un pericol.'],
  ])('eroarea %i (%s) are mesaj și nu arată succes', async (status, code, message) => {
    server.use(
      http.post(URL_CREATE, () =>
        HttpResponse.json({ error: { code, message: 'x', details: {} } }, { status }),
      ),
    );
    renderForm();
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Trimite raportul' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByText(/Raportul a fost trimis/)).not.toBeInTheDocument();
  });

  it('folosește poziția curentă', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: {
        getCurrentPosition: (
          ok: (p: { coords: { latitude: number; longitude: number } }) => void,
        ) => ok({ coords: { latitude: 45.4, longitude: 25.45 } }),
      },
    });
    renderForm();
    await userEvent.click(screen.getByRole('button', { name: 'Folosește poziția mea' }));
    expect(screen.getByLabelText('Latitudine')).toHaveValue('45.4');
    expect(screen.getByLabelText('Longitudine')).toHaveValue('25.45');
  });

  it('arată un mesaj când poziția nu poate fi aflată', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: { getCurrentPosition: (_ok: unknown, fail: () => void) => fail() },
    });
    renderForm();
    await userEvent.click(screen.getByRole('button', { name: 'Folosește poziția mea' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nu am putut afla poziția ta');
  });
});
