import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../../../../../../packages/i18n/locales/en/saved.json';
import ro from '../../../../../../packages/i18n/locales/ro/saved.json';
import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { SaveTrailButton } from '../SaveTrailButton';

const push = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/trails/bucegi-cabana-exemplu',
  useRouter: () => ({ push }),
}));

const api = (path: string) => `${API_URL}/api/v1/me/saved-trails${path}`;
const error = (code: string, status: number) =>
  HttpResponse.json({ error: { code, message: code, details: {} } }, { status });

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ saved: locale === 'ro' ? ro : en }}>
      <QueryClientProvider client={makeQueryClient()}>
        <SaveTrailButton trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function idsReturn(ids: string[]) {
  server.use(http.get(api('/ids'), () => HttpResponse.json({ ids })));
}

beforeEach(() => push.mockClear());

describe('SaveTrailButton', () => {
  it('arată „Salvează” când traseul nu e salvat și „Salvat” când e', async () => {
    idsReturn([]);
    const { unmount } = show();
    expect(await screen.findByRole('button', { name: 'Salvează' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    unmount();
    idsReturn([FULL.id]);
    show();
    expect(await screen.findByRole('button', { name: 'Salvat' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('textele merg și în engleză', async () => {
    idsReturn([]);
    show('en');
    expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('salvează optimist, înainte de răspunsul API-ului', async () => {
    idsReturn([]);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.put(api(`/${FULL.id}`), async () => {
        await gate;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Salvează' }));
    expect(await screen.findByRole('button', { name: 'Salvat' })).toBeInTheDocument();
    // After the API answers, the ids are read again and still say "saved".
    idsReturn([FULL.id]);
    release();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvat' })).toBeInTheDocument());
  });

  it('anulează vizual și arată mesajul când salvarea eșuează', async () => {
    idsReturn([]);
    server.use(http.put(api(`/${FULL.id}`), () => error('internal_error', 500)));
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Salvează' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ro.button.error);
    expect(screen.getByRole('button', { name: 'Salvează' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('anulează eliminarea când DELETE eșuează', async () => {
    idsReturn([FULL.id]);
    server.use(http.delete(api(`/${FULL.id}`), () => error('internal_error', 500)));
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Salvat' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ro.button.error);
    expect(screen.getByRole('button', { name: 'Salvat' })).toBeInTheDocument();
  });

  it('spune când s-a atins limita de salvări', async () => {
    idsReturn([]);
    server.use(http.put(api(`/${FULL.id}`), () => error('saved_limit_reached', 422)));
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Salvează' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ro.button.limitReached);
  });

  it('trimite utilizatorul anonim la /login cu next corect, fără să salveze', async () => {
    server.use(http.get(api('/ids'), () => error('unauthorized', 401)));
    const put = vi.fn();
    server.use(
      http.put(api(`/${FULL.id}`), () => (put(), new HttpResponse(null, { status: 204 }))),
    );
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Salvează' }));
    expect(push).toHaveBeenCalledWith('/login?next=%2Ftrails%2Fbucegi-cabana-exemplu');
    expect(put).not.toHaveBeenCalled();
  });

  it('nu pretinde că știe starea când API-ul e indisponibil', async () => {
    server.use(http.get(api('/ids'), () => error('internal_error', 500)));
    show();
    expect(await screen.findByRole('alert', {}, { timeout: 3000 })).toHaveTextContent(
      ro.button.unavailable,
    );
    expect(screen.getByRole('button', { name: 'Salvează' })).toBeDisabled();
  });
});
