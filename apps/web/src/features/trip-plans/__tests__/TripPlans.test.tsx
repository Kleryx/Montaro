import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps, ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import ro from '../../../../../../packages/i18n/locales/ro/trip-plans.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { ContactAnswer } from '../ContactAnswer';
import { addHours, validateTrip } from '../form';
import { TripPlansPage } from '../TripPlansPage';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const api = (path: string) => `${API_URL}/api/v1${path}`;

function show(ui: ReactElement) {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ 'trip-plans': ro }}>
      <QueryClientProvider client={makeQueryClient()}>{ui}</QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const PLAN = {
  id: 'p1',
  status: 'active',
  title: 'Bușteni – Omu',
  start_at: '2026-07-14T06:00:00Z',
  expected_return_at: '2026-07-14T16:00:00Z',
  contact: { name: 'Mara', email: 'mara@exemplu.ro' },
  notes: null,
};

function listReturns(items: unknown[]) {
  server.use(http.get(api('/trip-plans'), () => HttpResponse.json({ items })));
}

const base = {
  planId: null,
  trailId: 't1',
  startAt: '2026-07-14T06:00',
  returnAt: '2026-07-14T16:00',
  contactName: 'Mara',
  contactEmail: 'mara@exemplu.ro',
  notes: '',
};

describe('validateTrip', () => {
  it('accepts a valid plan', () => {
    expect(validateTrip(base)).toEqual({});
  });
  it('needs exactly a trail or a saved plan', () => {
    expect(validateTrip({ ...base, trailId: null }).trailId).toBe('trail_required');
    expect(validateTrip({ ...base, trailId: null, planId: 'x' })).toEqual({});
  });
  it('checks the order of the times and the 7-day limit', () => {
    expect(validateTrip({ ...base, returnAt: '2026-07-14T05:00' }).returnAt).toBe(
      'return_after_start',
    );
    expect(validateTrip({ ...base, returnAt: '2026-07-14T06:00' }).returnAt).toBe(
      'return_after_start',
    );
    expect(validateTrip({ ...base, returnAt: '2026-07-21T06:00' })).toEqual({});
    expect(validateTrip({ ...base, returnAt: '2026-07-21T06:01' }).returnAt).toBe(
      'return_max_7_days',
    );
  });
  it('checks contact and notes', () => {
    expect(validateTrip({ ...base, contactName: ' ' }).contactName).toBeDefined();
    expect(validateTrip({ ...base, contactName: 'x'.repeat(81) }).contactName).toBeDefined();
    expect(validateTrip({ ...base, contactEmail: 'nu-e-email' }).contactEmail).toBe(
      'email_invalid',
    );
    expect(validateTrip({ ...base, notes: 'x'.repeat(501) }).notes).toBe('notes_length');
  });
  it('adds hours', () => {
    expect(addHours('2026-07-14T16:00:00Z', 2)).toBe('2026-07-14T18:00:00.000Z');
  });
});

describe('TripPlansPage form', () => {
  it('explains the 60-minute rule before saving', () => {
    listReturns([]);
    show(<TripPlansPage />);
    expect(
      screen.getByText(/Dacă nu confirmi întoarcerea la 60 de minute după ora stabilită/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Montaro nu anunță Salvamont sau 112\./)).toBeInTheDocument();
  });

  it('shows validation errors linked to the fields and sends nothing', async () => {
    listReturns([]);
    let sent = false;
    server.use(
      http.post(api('/trip-plans'), () => {
        sent = true;
        return HttpResponse.json(
          { id: 'x', status: 'pending_contact_confirmation' },
          { status: 201 },
        );
      }),
    );
    show(<TripPlansPage />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Data și ora plecării'), '2026-07-14T06:00');
    await user.type(screen.getByLabelText('Ora estimată de întoarcere'), '2026-07-14T05:00');
    await user.click(screen.getByRole('button', { name: 'Salvează planul' }));
    expect(screen.getByLabelText('Ora estimată de întoarcere')).toHaveAccessibleDescription(
      expect.stringContaining('Întoarcerea trebuie să fie după plecare.'),
    );
    expect(screen.getByText('Alege un traseu.')).toBeInTheDocument();
    expect(sent).toBe(false);
  });

  it('sends the contract request for a chosen trail', async () => {
    listReturns([]);
    server.use(
      http.get(api('/search'), () =>
        HttpResponse.json({
          items: [{ type: 'trail', id: 't1', name: 'Bușteni – Omu', subtitle: null }],
        }),
      ),
    );
    let body: unknown;
    server.use(
      http.post(api('/trip-plans'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { id: 'n1', status: 'pending_contact_confirmation' },
          { status: 201 },
        );
      }),
    );
    show(<TripPlansPage />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Traseu'), 'Omu');
    await user.click(screen.getByRole('button', { name: 'Caută traseul' }));
    await user.click(await screen.findByRole('button', { name: /Bușteni – Omu/ }));
    await user.type(screen.getByLabelText('Data și ora plecării'), '2026-07-14T06:00');
    await user.type(screen.getByLabelText('Ora estimată de întoarcere'), '2026-07-14T16:00');
    await user.type(screen.getByLabelText('Numele persoanei de contact'), 'Mara');
    await user.type(screen.getByLabelText('E-mailul persoanei de contact'), 'mara@exemplu.ro');
    await user.click(screen.getByRole('button', { name: 'Salvează planul' }));
    expect(await screen.findByText(/Așteaptă acceptul contactului/)).toBeInTheDocument();
    expect(body).toEqual({
      plan_id: null,
      trail_id: 't1',
      start_at: new Date('2026-07-14T06:00').toISOString(),
      expected_return_at: new Date('2026-07-14T16:00').toISOString(),
      contact: { name: 'Mara', email: 'mara@exemplu.ro' },
      notes: '',
    });
  });

  it('sends plan_id for a saved plan and no trail', async () => {
    listReturns([]);
    let body: Record<string, unknown> = {};
    server.use(
      http.post(api('/trip-plans'), async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          { id: 'n1', status: 'pending_contact_confirmation' },
          { status: 201 },
        );
      }),
    );
    show(<TripPlansPage planId="3f2b8c1e-0000-4000-8000-000000000001" />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Data și ora plecării'), '2026-07-14T06:00');
    await user.type(screen.getByLabelText('Ora estimată de întoarcere'), '2026-07-14T16:00');
    await user.type(screen.getByLabelText('Numele persoanei de contact'), 'Mara');
    await user.type(screen.getByLabelText('E-mailul persoanei de contact'), 'mara@exemplu.ro');
    await user.click(screen.getByRole('button', { name: 'Salvează planul' }));
    await waitFor(() => expect(body.plan_id).toBe('3f2b8c1e-0000-4000-8000-000000000001'));
    expect(body.trail_id).toBeNull();
  });

  it('shows the error when saving fails, without false success', async () => {
    listReturns([]);
    server.use(
      http.post(api('/trip-plans'), () =>
        HttpResponse.json(
          { error: { code: 'internal_error', message: 'x', details: {} } },
          { status: 500 },
        ),
      ),
    );
    show(<TripPlansPage planId="3f2b8c1e-0000-4000-8000-000000000001" />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Data și ora plecării'), '2026-07-14T06:00');
    await user.type(screen.getByLabelText('Ora estimată de întoarcere'), '2026-07-14T16:00');
    await user.type(screen.getByLabelText('Numele persoanei de contact'), 'Mara');
    await user.type(screen.getByLabelText('E-mailul persoanei de contact'), 'mara@exemplu.ro');
    await user.click(screen.getByRole('button', { name: 'Salvează planul' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nu am putut salva planul.');
    expect(screen.queryByText(/Planul a fost salvat/)).not.toBeInTheDocument();
  });
});

describe('TripList', () => {
  it('shows the waiting state and only offers Cancel before the contact accepts', async () => {
    listReturns([{ ...PLAN, status: 'pending_contact_confirmation' }]);
    show(<TripPlansPage />);
    const card = await screen.findByRole('article', { name: 'Bușteni – Omu' });
    expect(within(card).getByText(/Stare: Așteaptă acceptul contactului/)).toBeInTheDocument();
    expect(
      within(card).getByText(/nu e activ până când persoana de contact acceptă/),
    ).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Anulează' })).toBeInTheDocument();
    expect(
      within(card).queryByRole('button', { name: 'Am ajuns cu bine' }),
    ).not.toBeInTheDocument();
  });

  it.each(['contact_declined', 'completed', 'cancelled'])(
    'has no actions when %s',
    async (status) => {
      listReturns([{ ...PLAN, status }]);
      show(<TripPlansPage />);
      const card = await screen.findByRole('article');
      expect(within(card).queryAllByRole('button')).toHaveLength(0);
    },
  );

  it('checks in', async () => {
    listReturns([PLAN]);
    let called = false;
    server.use(
      http.post(api('/trip-plans/p1/check-in'), () => {
        called = true;
        listReturns([{ ...PLAN, status: 'completed' }]);
        return HttpResponse.json({ status: 'completed' });
      }),
    );
    show(<TripPlansPage />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Am ajuns cu bine' }));
    await waitFor(() => expect(called).toBe(true));
    expect(await screen.findByText(/Stare: Încheiat/)).toBeInTheDocument();
  });

  it('extends by 1 hour, 2 hours or a chosen time', async () => {
    listReturns([PLAN]);
    const sent: string[] = [];
    server.use(
      http.post(api('/trip-plans/p1/extend'), async ({ request }) => {
        sent.push(((await request.json()) as { expected_return_at: string }).expected_return_at);
        return HttpResponse.json({});
      }),
    );
    show(<TripPlansPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Prelungește cu 1 oră' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Prelungește cu 2 ore' }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0]).toBe('2026-07-14T17:00:00.000Z');
    expect(sent[1]).toBe('2026-07-14T18:00:00.000Z');
    await user.click(screen.getByRole('button', { name: 'Alege altă oră' }));
    const input = screen.getByLabelText('Noua oră de întoarcere');
    await user.clear(input);
    await user.type(input, '2026-07-14T20:30');
    await user.click(screen.getByRole('button', { name: 'Prelungește' }));
    await waitFor(() => expect(sent).toHaveLength(3));
    expect(sent[2]).toBe(new Date('2026-07-14T20:30').toISOString());
  });

  it('cancels', async () => {
    listReturns([PLAN]);
    let called = false;
    server.use(
      http.post(api('/trip-plans/p1/cancel'), () => {
        called = true;
        return HttpResponse.json({});
      }),
    );
    show(<TripPlansPage />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Anulează' }));
    await waitFor(() => expect(called).toBe(true));
  });

  it('shows an error when an action fails', async () => {
    listReturns([PLAN]);
    server.use(
      http.post(api('/trip-plans/p1/check-in'), () =>
        HttpResponse.json(
          { error: { code: 'conflict', message: 'x', details: {} } },
          { status: 409 },
        ),
      ),
    );
    show(<TripPlansPage />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Am ajuns cu bine' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Acțiunea nu a reușit');
  });

  it('asks anonymous visitors to log in', async () => {
    server.use(
      http.get(api('/trip-plans'), () =>
        HttpResponse.json(
          { error: { code: 'unauthorized', message: 'x', details: {} } },
          { status: 401 },
        ),
      ),
    );
    show(<TripPlansPage />);
    expect(
      await screen.findByRole('link', { name: 'Intră în cont ca să-ți vezi planurile.' }),
    ).toBeInTheDocument();
  });
});

describe('ContactAnswer', () => {
  it.each([
    ['confirm', 'Accept', /ai acceptat/i],
    ['decline', 'Refuz', /Am înregistrat refuzul/],
  ] as const)('%s sends the token', async (answer, button, done) => {
    let body: unknown;
    server.use(
      http.post(api(`/public/trip-plans/${answer}`), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({});
      }),
    );
    show(<ContactAnswer answer={answer} token="tok" />);
    await userEvent.setup().click(screen.getByRole('button', { name: button }));
    expect(await screen.findByText(done)).toBeInTheDocument();
    expect(body).toEqual({ token: 'tok' });
  });

  it('says the link expired for a 410 token_expired', async () => {
    server.use(
      http.post(api('/public/trip-plans/confirm'), () =>
        HttpResponse.json(
          { error: { code: 'token_expired', message: 'x', details: {} } },
          { status: 410 },
        ),
      ),
    );
    show(<ContactAnswer answer="confirm" token="old" />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Accept' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Linkul a expirat.');
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument();
  });

  it('without a token shows an invalid link and no button', () => {
    show(<ContactAnswer answer="decline" token={null} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Linkul nu e valid.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
