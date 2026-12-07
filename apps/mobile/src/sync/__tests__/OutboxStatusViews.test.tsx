import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { IntlProvider } from 'use-intl';

import { createTestDatabase } from '@/db/test-utils';
import { loadMessages, type Locale } from '@/lib/i18n';

import { SyncProvider } from '../context';
import { Outbox } from '../outbox';
import { OutboxBanner, OutboxErrorList } from '../OutboxStatusViews';
import { Processor } from '../processor';

async function mount(locale: Locale = 'ro') {
  const { db } = createTestDatabase();
  const outbox = new Outbox(db);
  const processor = new Processor(outbox, { isOnline: async () => false });
  const run = jest.spyOn(processor, 'run');
  await render(
    <IntlProvider locale={locale} messages={loadMessages(locale)} timeZone="Europe/Bucharest">
      <SyncProvider value={{ outbox, processor }}>
        <OutboxBanner />
        <OutboxErrorList />
      </SyncProvider>
    </IntlProvider>,
  );
  return { outbox, run };
}

describe('OutboxBanner', () => {
  it('shows nothing when the queue is empty', async () => {
    await mount();
    expect(screen.queryByTestId('outbox-banner')).toBeNull();
  });

  it('counts the pending operations, with Romanian plurals', async () => {
    const { outbox } = await mount();
    await act(async () => void outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/1' }));
    expect(screen.getByText(/1 element se trimite când ai internet/)).toBeTruthy();
    await act(async () => void outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/2' }));
    expect(screen.getByText(/2 elemente se trimit când ai internet/)).toBeTruthy();
    await act(async () => {
      for (let i = 3; i <= 20; i += 1)
        outbox.enqueue({ kind: 'a', method: 'POST', path: `/a/${i}` });
    });
    expect(screen.getByText(/20 de elemente se trimit când ai internet/)).toBeTruthy();
  });

  it('is in English too, and says when the queue waits for sign-in', async () => {
    const { outbox } = await mount('en');
    await act(async () => {
      outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/1' });
      outbox.setPausedForAuth(true);
    });
    expect(screen.getByText(/1 item will be sent when you are online/)).toBeTruthy();
    expect(screen.getByText('Sending is paused until you sign in again.')).toBeTruthy();
  });
});

describe('OutboxErrorList', () => {
  it('lists the errors with the API message, retry and discard', async () => {
    const { outbox, run } = await mount();
    let one = 0;
    let two = 0;
    await act(async () => {
      one = outbox.enqueue({
        kind: 'activity',
        method: 'POST',
        path: '/api/v1/activities',
        body: { client_id: 'c1' },
      });
      two = outbox.enqueue({ kind: 'mystery', method: 'POST', path: '/x' });
      outbox.markError(one, 'Numele e prea lung.');
      outbox.markError(two, '');
    });
    expect(screen.getByText('2 elemente nu au putut fi trimise')).toBeTruthy();
    expect(screen.getByText('Numele e prea lung.')).toBeTruthy();
    expect(screen.getByText(/Activitate/)).toBeTruthy();
    expect(screen.getByText(/Modificare/)).toBeTruthy();
    expect(screen.getByText('Motiv necunoscut.')).toBeTruthy();
    expect(screen.queryByTestId('outbox-banner')).toBeNull();

    const retries = screen.getAllByRole('button', { name: 'Reîncearcă' });
    const firstRetry = retries[0];
    if (!firstRetry) throw new Error('no retry button');
    await fireEvent.press(firstRetry);
    expect(run).toHaveBeenCalled();
    expect(outbox.status()).toMatchObject({ pending: 1, errors: [{ id: two }] });
    expect(screen.getByText(/1 element se trimite/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Renunță' }));
    expect(outbox.status()).toMatchObject({ pending: 1, errors: [] });
    expect(screen.queryByText(/nu a putut fi trimis/)).toBeNull();
  });
});
