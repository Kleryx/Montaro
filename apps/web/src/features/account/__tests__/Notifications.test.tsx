import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { server } from '@/test/server';

import { NotificationsForm } from '../NotificationsForm';
import { account, apiError, renderAccount, url } from './helpers';

// Radix Switch measures itself; jsdom has no ResizeObserver.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const PREFS = {
  alerts_saved_trails: true,
  trip_plan: true,
  community_replies: true,
  product_news: false,
  channels: { push: true, email: true },
};

describe('preferințele de notificare', () => {
  it('se încarcă și se salvează', async () => {
    let body: unknown;
    server.use(
      http.get(url('/me/notification-preferences'), () => HttpResponse.json(PREFS)),
      http.patch(url('/me/notification-preferences'), async ({ request }) => {
        const sent = (await request.json()) as typeof PREFS;
        body = sent;
        return HttpResponse.json(sent);
      }),
    );
    const user = userEvent.setup();
    renderAccount(<NotificationsForm />);
    const news = await screen.findByRole('switch', { name: account.notifications.product_news });
    expect(news).not.toBeChecked();
    await user.click(news);
    await user.click(screen.getByRole('switch', { name: account.notifications.email }));
    await user.click(screen.getByRole('button', { name: account.notifications.save }));
    expect(await screen.findByText(account.notifications.saved)).toBeInTheDocument();
    expect(body).toEqual({
      ...PREFS,
      product_news: true,
      channels: { push: true, email: false },
    });
    expect(screen.getByRole('switch', { name: account.notifications.product_news })).toBeChecked();
  });

  it('arată eroarea când salvarea eșuează', async () => {
    server.use(
      http.get(url('/me/notification-preferences'), () => HttpResponse.json(PREFS)),
      http.patch(url('/me/notification-preferences'), () =>
        HttpResponse.json(apiError('boom'), { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    renderAccount(<NotificationsForm />);
    await screen.findByRole('switch', { name: account.notifications.trip_plan });
    await user.click(screen.getByRole('button', { name: account.notifications.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent(account.errors.generic);
    expect(screen.queryByText(account.notifications.saved)).not.toBeInTheDocument();
  });

  it('arată eroarea când încărcarea eșuează', async () => {
    server.use(
      http.get(url('/me/notification-preferences'), () =>
        HttpResponse.json(apiError('boom'), { status: 500 }),
      ),
    );
    renderAccount(<NotificationsForm />);
    // 5xx answers are retried once before the error shows.
    expect(
      await screen.findByText(account.notifications.loadError, undefined, { timeout: 4000 }),
    ).toBeInTheDocument();
  });
});
