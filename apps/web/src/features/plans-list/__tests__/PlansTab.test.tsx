import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import ro from '../../../../../../packages/i18n/locales/ro/planner-save.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { PlansTab } from '../PlansTab';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const PLANS = `${API_URL}/api/v1/plans`;

function summary(id: string, name: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name,
    description: null,
    profile: 'hiking',
    stats: {
      length_m: 9800,
      ascent_m: 640,
      descent_m: 100,
      duration_s: null,
      min_ele_m: null,
      max_ele_m: null,
    },
    visibility: 'private',
    share_url: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-02T10:00:00Z',
    ...overrides,
  };
}

function show() {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ 'planner-save': ro }}>
      <QueryClientProvider client={makeQueryClient()}>
        <PlansTab />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('PlansTab', () => {
  it('lista goală trimite la planificator', async () => {
    server.use(http.get(PLANS, () => HttpResponse.json({ items: [], next_cursor: null })));
    show();
    expect(await screen.findByText('Nu ai salvat încă niciun plan.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Planifică o tură' })).toHaveAttribute('href', '/plan');
  });

  it('arată numele, lungimea, urcarea și data; „Deschide” duce la /plan?plan=<id>', async () => {
    server.use(
      http.get(PLANS, () =>
        HttpResponse.json({
          items: [
            summary('p1', 'Bucegi'),
            summary('p2', 'Fără urcare', {
              stats: {
                length_m: 1000,
                ascent_m: null,
                descent_m: null,
                duration_s: null,
                min_ele_m: null,
                max_ele_m: null,
              },
            }),
          ],
          next_cursor: null,
        }),
      ),
    );
    show();
    const card = await screen.findByRole('article', { name: 'Bucegi' });
    expect(card).toHaveTextContent('9,8 km');
    expect(card).toHaveTextContent('640 m');
    expect(within(card).getByRole('link', { name: 'Deschide planul: Bucegi' })).toHaveAttribute(
      'href',
      '/plan?plan=p1',
    );
    expect(screen.getByRole('article', { name: 'Fără urcare' })).toHaveTextContent('necunoscut');
  });

  it('„Copiază linkul” apare doar pentru planurile cu link și copiază adresa', async () => {
    server.use(
      http.get(PLANS, () =>
        HttpResponse.json({
          items: [
            summary('p1', 'Privat'),
            summary('p2', 'Public', {
              visibility: 'link',
              share_url: 'https://montaro.test/plan?plan=p2',
            }),
          ],
          next_cursor: null,
        }),
      ),
    );
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    show();
    await screen.findByRole('article', { name: 'Privat' });
    expect(screen.getAllByRole('button', { name: /Copiază linkul/ })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Copiază linkul planului: Public' }));
    expect(writeText).toHaveBeenCalledWith('https://montaro.test/plan?plan=p2');
  });

  it('șterge un plan după confirmare', async () => {
    let items = [summary('p1', 'Bucegi')];
    const deleted: string[] = [];
    server.use(
      http.get(PLANS, () => HttpResponse.json({ items, next_cursor: null })),
      http.delete(`${PLANS}/:id`, ({ params }) => {
        deleted.push(String(params.id));
        items = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('button', { name: 'Șterge planul: Bucegi' }));
    const dialog = screen.getByRole('dialog', { name: 'Ștergi planul?' });
    await user.click(within(dialog).getByRole('button', { name: 'Șterge' }));
    await waitFor(() => expect(deleted).toEqual(['p1']));
    expect(await screen.findByText('Nu ai salvat încă niciun plan.')).toBeInTheDocument();
  });

  it('o eroare de încărcare se afișează cu „Reîncearcă”', async () => {
    server.use(
      http.get(PLANS, () =>
        HttpResponse.json({ error: { code: 'x', message: 'x', details: {} } }, { status: 400 }),
      ),
    );
    show();
    expect(await screen.findByText('Nu am putut încărca planurile.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reîncearcă' })).toBeInTheDocument();
  });
});
