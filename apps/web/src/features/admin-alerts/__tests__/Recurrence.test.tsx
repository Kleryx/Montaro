import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import admin from '../../../../../../packages/i18n/locales/ro/admin.json';
import ro from '../../../../../../packages/i18n/locales/ro/admin-alerts.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AlertForm } from '../AlertForm';
import { parseMonthDay, toMonthDay } from '../display';
import type { Alert } from '../schemas';

// The map needs WebGL; a click on this stand-in adds a point.
vi.mock('../DrawMap', () => ({
  DrawMap: ({ onAdd }: { onAdd: (point: [number, number]) => void }) => (
    <button type="button" onClick={() => onAdd([25, 46])}>
      clic pe hartă
    </button>
  ),
}));

const URL_ALERTS = `${API_URL}/api/v1/admin/alerts`;

const SAVED: Alert = {
  id: 'a1',
  type: 'closure',
  severity: 'warning',
  title: { ro: 'Drum închis iarna', en: null },
  body: { ro: 'Traseul e închis iarna.', en: null },
  source: { name: 'Parcul', url: 'https://parc.ro/a' },
  published_at: '2026-12-01T10:00:00Z',
  valid_from: '2026-12-01T10:00:00Z',
  valid_until: null,
  geometry: { type: 'Point', coordinates: [25, 46] },
  trail_ids: [],
  area_ids: [],
  recurrence: null,
  active_now: true,
  updated_at: '2026-12-01T10:00:00Z',
};

function mount(alert: Alert | null = null) {
  const onSaved = vi.fn();
  render(
    <NextIntlClientProvider
      locale="ro"
      timeZone="Europe/Bucharest"
      messages={{ common, admin, 'admin-alerts': ro }}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <AlertForm alert={alert} scopeAreaIds={null} onSaved={onSaved} onCancel={vi.fn()} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  return { onSaved };
}

const type = (label: string, text: string) => userEvent.type(screen.getByLabelText(label), text);
const save = () => userEvent.click(screen.getByRole('button', { name: ro.form.save }));
const toggle = () => userEvent.click(screen.getByLabelText(ro.form.recurring));

async function fillValid() {
  await type(ro.form.titleRo, 'Drum închis iarna');
  await type(ro.form.bodyRo, 'Traseul e închis iarna.');
  await type(ro.form.sourceName, 'Parcul');
  await type(ro.form.sourceUrl, 'https://parc.ro/a');
  await userEvent.click(screen.getByRole('radio', { name: ro.draw.point }));
  await userEvent.click(screen.getByRole('button', { name: 'clic pe hartă' }));
}

async function fillWindow(
  fromDay: string,
  fromMonth: string,
  untilDay: string,
  untilMonth: string,
) {
  await type(ro.form.recurrenceFromMonth, fromMonth);
  await type(ro.form.recurrenceFromDay, fromDay);
  await type(ro.form.recurrenceUntilMonth, untilMonth);
  await type(ro.form.recurrenceUntilDay, untilDay);
}

function captureCreate(body: Alert = SAVED) {
  const calls: unknown[] = [];
  server.use(
    http.post(URL_ALERTS, async ({ request }) => {
      calls.push(await request.json());
      return HttpResponse.json(body, { status: 201 });
    }),
  );
  return calls;
}

describe('datele MM-DD', () => {
  it('acceptă 29 februarie și respinge 31 aprilie', () => {
    expect(toMonthDay('2', '29')).toBe('02-29');
    expect(toMonthDay('4', '31')).toBeNull();
    expect(toMonthDay('13', '1')).toBeNull();
    expect(toMonthDay('', '1')).toBeNull();
    expect(toMonthDay('11', '1')).toBe('11-01');
    expect(parseMonthDay('06-30')).toEqual({ month: 6, day: 30 });
    expect(parseMonthDay('04-31')).toBeNull();
  });
});

describe('câmpul „Se repetă anual”', { timeout: 30_000 }, () => {
  it('fără bifă nu apar datele și se trimite recurrence null', async () => {
    const calls = captureCreate();
    const { onSaved } = mount();
    expect(screen.queryByLabelText(ro.form.recurrenceFromMonth)).not.toBeInTheDocument();
    await fillValid();
    await save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls[0]).toMatchObject({ recurrence: null });
  });

  it('arată previzualizarea și trimite recurrence', async () => {
    const calls = captureCreate();
    const { onSaved } = mount();
    await fillValid();
    await toggle();
    await fillWindow('1', '11', '30', '6');
    expect(
      screen.getByText('Activă în fiecare an între 1 noiembrie și 30 iunie'),
    ).toBeInTheDocument();
    await save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls[0]).toMatchObject({
      recurrence: { type: 'yearly', from: '11-01', until: '06-30' },
    });
  });

  it('o dată care nu există nu se trimite', async () => {
    const calls = captureCreate();
    mount();
    await fillValid();
    await toggle();
    await fillWindow('31', '4', '30', '6');
    expect(screen.queryByText(/Activă în fiecare an între/)).not.toBeInTheDocument();
    await save();
    expect(await screen.findByText(ro.errors.recurrenceInvalid)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('o alertă cu recurență se deschide cu datele ei', () => {
    mount({ ...SAVED, recurrence: { type: 'yearly', from: '11-01', until: '06-30' } });
    expect(screen.getByLabelText(ro.form.recurring)).toBeChecked();
    expect(screen.getByLabelText(ro.form.recurrenceFromMonth)).toHaveValue(11);
    expect(screen.getByLabelText(ro.form.recurrenceUntilDay)).toHaveValue(30);
    expect(
      screen.getByText('Activă în fiecare an între 1 noiembrie și 30 iunie'),
    ).toBeInTheDocument();
  });

  it('dezbifarea trimite recurrence null la editare', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.patch(`${URL_ALERTS}/a1`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(SAVED);
      }),
    );
    const { onSaved } = mount({
      ...SAVED,
      recurrence: { type: 'yearly', from: '11-01', until: '06-30' },
    });
    await toggle();
    await save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(bodies[0]).toMatchObject({ recurrence: null });
  });

  it('eroarea invalid_recurrence a serverului apare lângă câmp', async () => {
    server.use(
      http.post(URL_ALERTS, () =>
        HttpResponse.json(
          { error: { code: 'invalid_recurrence', message: 'x', details: {} } },
          { status: 422 },
        ),
      ),
    );
    mount();
    await fillValid();
    await toggle();
    await fillWindow('1', '11', '30', '6');
    fireEvent.click(screen.getByRole('button', { name: ro.form.save }));
    expect(await screen.findByText(ro.errors.invalid_recurrence)).toBeInTheDocument();
  });
});
