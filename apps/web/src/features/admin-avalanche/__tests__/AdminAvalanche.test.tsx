import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import admin from '../../../../../../packages/i18n/locales/ro/admin.json';
import ro from '../../../../../../packages/i18n/locales/ro/avalanche.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { BulletinForm } from '../BulletinForm';
import { BulletinList } from '../BulletinList';
import type { Bulletin } from '../schemas';

const URL_BULLETINS = `${API_URL}/api/v1/admin/avalanche-bulletins`;

const SAVED: Bulletin = {
  id: 'b1',
  valid_from: '2026-12-01T06:00:00Z',
  valid_until: '2026-12-02T06:00:00Z',
  level_below: 2,
  level_above: 3,
  elevation_threshold_m: 1800,
  source_name: 'ANM',
  source_url: 'https://www.meteoromania.ro/buletin',
  published_at: '2026-12-01T05:00:00Z',
  note_ro: null,
  note_en: null,
  area_ids: ['a1'],
  areas: [{ id: 'a1', name: 'Munții Făgăraș', kind: 'massif' }],
  active: true,
  updated_at: '2026-12-01T05:00:00Z',
};

function wrap(children: React.ReactNode) {
  return (
    <NextIntlClientProvider
      locale="ro"
      timeZone="Europe/Bucharest"
      messages={{ common, admin, avalanche: ro }}
    >
      <QueryClientProvider client={makeQueryClient()}>{children}</QueryClientProvider>
    </NextIntlClientProvider>
  );
}

function mountForm(bulletin: Bulletin | null = null) {
  const onSaved = vi.fn();
  render(wrap(<BulletinForm bulletin={bulletin} onSaved={onSaved} onCancel={vi.fn()} />));
  return { onSaved };
}

const f = ro.admin.form;
const type = (label: string, text: string) => userEvent.type(screen.getByLabelText(label), text);
const setValue = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => userEvent.click(screen.getByRole('button', { name: f.save }));

async function fillValid() {
  await userEvent.selectOptions(screen.getByLabelText(f.levelBelow), '2');
  await userEvent.selectOptions(screen.getByLabelText(f.levelAbove), '3');
  await type(f.threshold, '1800');
  await type(f.sourceName, 'ANM');
  await type(f.sourceUrl, 'https://www.meteoromania.ro/buletin');
  setValue(f.publishedAt, '2026-12-01T07:00');
  setValue(f.validFrom, '2026-12-01T08:00');
  setValue(f.validUntil, '2026-12-02T08:00');
  server.use(
    http.get(`${API_URL}/api/v1/search`, () =>
      HttpResponse.json({ items: [{ type: 'area', id: 'a1', name: 'Munții Făgăraș' }] }),
    ),
  );
  await type(ro.admin.areas.search, 'Făg');
  await userEvent.click(await screen.findByRole('button', { name: /Munții Făgăraș/ }));
}

describe('BulletinForm', () => {
  it('trimite buletinul cu sursa și perioada', async () => {
    let body: Record<string, unknown> | null = null;
    server.use(
      http.post(URL_BULLETINS, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(SAVED, { status: 201 });
      }),
    );
    const { onSaved } = mountForm();
    await fillValid();
    await save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(body).toMatchObject({
      level_below: 2,
      level_above: 3,
      elevation_threshold_m: 1800,
      source_name: 'ANM',
      source_url: 'https://www.meteoromania.ro/buletin',
      area_ids: ['a1'],
      note_ro: null,
      note_en: null,
    });
    const sent = body as unknown as { valid_from: string; valid_until: string };
    expect(sent.valid_until > sent.valid_from).toBe(true);
  });

  it('nu trimite nimic fără sursă', async () => {
    let called = false;
    server.use(
      http.post(URL_BULLETINS, () => {
        called = true;
        return HttpResponse.json(SAVED, { status: 201 });
      }),
    );
    mountForm();
    await fillValid();
    await userEvent.clear(screen.getByLabelText(f.sourceName));
    await save();
    expect(await screen.findByText(ro.admin.errors.sourceNameRequired)).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('refuză o sursă care nu e https', async () => {
    mountForm();
    await fillValid();
    await userEvent.clear(screen.getByLabelText(f.sourceUrl));
    await type(f.sourceUrl, 'http://exemplu.ro/buletin');
    await save();
    expect(await screen.findByText(ro.admin.errors.sourceUrlRequired)).toBeInTheDocument();
  });

  it('refuză o perioadă cu sfârșitul înainte de început', async () => {
    mountForm();
    await fillValid();
    setValue(f.validUntil, '2026-11-30T08:00');
    await save();
    expect(await screen.findByText(ro.admin.errors.invalidValidity)).toBeInTheDocument();
  });

  it('cere cel puțin o zonă și un nivel ales', async () => {
    mountForm();
    await save();
    expect(await screen.findByText(ro.admin.errors.areasRequired)).toBeInTheDocument();
    expect(screen.getAllByText(ro.admin.errors.levelRequired)).toHaveLength(2);
  });

  it('arată eroarea primită de la server, nu un succes', async () => {
    server.use(
      http.post(URL_BULLETINS, () =>
        HttpResponse.json({ error: { code: 'source_required', message: 'x' } }, { status: 422 }),
      ),
    );
    const { onSaved } = mountForm();
    await fillValid();
    await save();
    expect((await screen.findAllByText(ro.admin.errors.source_required)).length).toBeGreaterThan(0);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('la editare trimite PATCH cu valorile existente', async () => {
    let method = '';
    server.use(
      http.patch(`${URL_BULLETINS}/b1`, ({ request }) => {
        method = request.method;
        return HttpResponse.json(SAVED);
      }),
    );
    const { onSaved } = mountForm(SAVED);
    expect(screen.getByLabelText(f.sourceName)).toHaveValue('ANM');
    await save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(method).toBe('PATCH');
  });
});

describe('BulletinList', () => {
  it('arată buletinele cu starea scrisă', async () => {
    server.use(
      http.get(URL_BULLETINS, () => HttpResponse.json({ items: [SAVED], next_cursor: null })),
    );
    render(wrap(<BulletinList onNew={vi.fn()} onEdit={vi.fn()} />));
    expect(await screen.findByText(/Sursa: ANM/)).toBeInTheDocument();
    expect(screen.getByText(/Munții Făgăraș/)).toBeInTheDocument();
    expect(screen.getByText(/sub 1800 m/)).toBeInTheDocument();
  });

  it('arată starea goală', async () => {
    server.use(http.get(URL_BULLETINS, () => HttpResponse.json({ items: [], next_cursor: null })));
    render(wrap(<BulletinList onNew={vi.fn()} onEdit={vi.fn()} />));
    expect(await screen.findByText(ro.admin.list.empty)).toBeInTheDocument();
  });

  it('arată eroarea la încărcare, cu reîncercare', async () => {
    server.use(
      http.get(URL_BULLETINS, () =>
        HttpResponse.json({ error: { code: 'forbidden', message: 'x' } }, { status: 403 }),
      ),
    );
    render(wrap(<BulletinList onNew={vi.fn()} onEdit={vi.fn()} />));
    expect(await screen.findByText(ro.admin.list.loadFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ro.admin.retry })).toBeInTheDocument();
  });
});
