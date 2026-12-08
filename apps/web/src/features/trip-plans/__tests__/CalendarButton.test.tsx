import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import en from '../../../../../../packages/i18n/locales/en/trip-plans.json';
import ro from '../../../../../../packages/i18n/locales/ro/trip-plans.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { CalendarButton } from '../CalendarButton';
import { TripPlansPage } from '../TripPlansPage';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const api = (path: string) => `${API_URL}/api/v1${path}`;

function show(ui: React.ReactElement, locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ 'trip-plans': locale === 'ro' ? ro : en }}>
      <QueryClientProvider client={makeQueryClient()}>{ui}</QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const plan = (id: string, status: string) => ({
  id,
  status,
  title: 'Bușteni – Omu',
  start_at: '2026-07-14T06:00:00Z',
  expected_return_at: '2026-07-14T16:00:00Z',
  contact: { name: 'Mara', email: 'mara@exemplu.ro' },
  notes: null,
});

afterEach(() => vi.unstubAllGlobals());

describe('CalendarButton', () => {
  it('downloads the .ics file', async () => {
    let requested = 0;
    server.use(
      http.get(api('/trip-plans/p1/calendar.ics'), () => {
        requested += 1;
        return new HttpResponse('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', {
          headers: { 'content-type': 'text/calendar' },
        });
      }),
    );
    const create = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    show(<CalendarButton planId="p1" />);
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă în calendar' }));

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(requested).toBe(1);
    expect(create).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith('blob:x');
    click.mockRestore();
  });

  it('shows the error and no success when the download fails', async () => {
    server.use(
      http.get(api('/trip-plans/p1/calendar.ics'), () =>
        HttpResponse.json(
          { error: { code: 'not_found', message: 'Trip plan not found.' } },
          { status: 404 },
        ),
      ),
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    show(<CalendarButton planId="p1" />);
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă în calendar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ro.errors.calendarFailed);
    expect(click).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it('is translated in English', () => {
    show(<CalendarButton planId="p1" />, 'en');
    expect(screen.getByRole('button', { name: 'Add to calendar' })).toBeInTheDocument();
  });

  it('appears only on active plans in the list', async () => {
    server.use(
      http.get(api('/trip-plans'), () =>
        HttpResponse.json({
          items: [plan('a', 'active'), plan('b', 'pending_contact_confirmation')],
        }),
      ),
    );
    show(<TripPlansPage />);
    await screen.findAllByRole('article');
    expect(screen.getAllByRole('button', { name: 'Adaugă în calendar' })).toHaveLength(1);
  });
});
