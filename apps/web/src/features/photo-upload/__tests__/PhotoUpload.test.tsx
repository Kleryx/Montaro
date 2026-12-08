import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../../../../../../packages/i18n/locales/en/photos.json';
import ro from '../../../../../../packages/i18n/locales/ro/photos.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { PhotoUpload } from '../PhotoUpload';

const gps = vi.fn();
vi.mock('exifr', () => ({ gps: (file: File) => gps(file), default: { gps } }));

const TARGET = { type: 'trail' as const, id: '11111111-1111-4111-8111-111111111111' };
const api = (path: string) => `${API_URL}/api/v1/photos${path}`;
const error = (code: string, status: number) =>
  HttpResponse.json({ error: { code, message: code, details: {} } }, { status });

/** Fake XHR for the presigned PUT: reports progress, then answers with `status`. */
class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

let putStatus = 200;
let holdPut = false;
const puts: { url: string; type: string | undefined }[] = [];
class FakeXhr {
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  private url = '';
  private type: string | undefined;
  open(_method: string, url: string) {
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    if (name === 'Content-Type') this.type = value;
  }
  send() {
    puts.push({ url: this.url, type: this.type });
    queueMicrotask(() => {
      this.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 } as ProgressEvent);
      if (holdPut) return;
      this.status = putStatus;
      this.onload?.();
    });
  }
}

function image(name = 'vf-omu.jpg', type = 'image/jpeg', size = 1024) {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ photos: locale === 'ro' ? ro : en }}>
      <QueryClientProvider client={makeQueryClient()}>
        <PhotoUpload target={TARGET} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

let completeBodies: Record<string, unknown>[] = [];
let uploadBodies: Record<string, unknown>[] = [];

function happyApi() {
  server.use(
    http.post(api('/uploads'), async ({ request }) => {
      uploadBodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json(
        {
          upload_id: `up-${uploadBodies.length}`,
          upload_url: 'https://s3.montaro.test/bucket/key',
          expires_at: '2026-12-08T12:00:00Z',
        },
        { status: 201 },
      );
    }),
    http.post(api('/uploads/:id/complete'), async ({ request }) => {
      completeBodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json({ photo_id: 'p1', status: 'processing' }, { status: 202 });
    }),
  );
}

async function choose(...files: File[]) {
  // `applyAccept: false`: drag and drop, or a wrong file picked in "all files", skips `accept`.
  await userEvent
    .setup({ applyAccept: false })
    .upload(screen.getByLabelText('Alege fotografii'), files);
}

const send = () => userEvent.click(screen.getByRole('button', { name: 'Încarcă' }));

beforeEach(() => {
  putStatus = 200;
  holdPut = false;
  puts.length = 0;
  completeBodies = [];
  uploadBodies = [];
  gps.mockReset();
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});
afterEach(() => vi.unstubAllGlobals());

describe('PhotoUpload', () => {
  it('fără bifă, cererea complete nu conține location și EXIF nu e citit', async () => {
    happyApi();
    gps.mockResolvedValue({ latitude: 45.4, longitude: 25.5 });
    show();
    await choose(image());
    await userEvent.type(screen.getByLabelText('Legendă'), 'Vârful Omu');
    await userEvent.type(screen.getByLabelText('Text alternativ'), 'Creastă cu nori');
    await send();
    await screen.findByText('Fotografiile au fost trimise.');
    expect(completeBodies).toHaveLength(1);
    expect(completeBodies[0]).not.toHaveProperty('location');
    expect(completeBodies[0]).toMatchObject({ caption: 'Vârful Omu', alt_text: 'Creastă cu nori' });
    expect(gps).not.toHaveBeenCalled();
    expect(uploadBodies[0]).toEqual({
      content_type: 'image/jpeg',
      size_bytes: 1024,
      target: TARGET,
    });
    expect(puts).toEqual([{ url: 'https://s3.montaro.test/bucket/key', type: 'image/jpeg' }]);
  });

  it('cu bifă, locația din EXIF e trimisă', async () => {
    happyApi();
    gps.mockResolvedValue({ latitude: 45.4, longitude: 25.5 });
    show();
    await choose(image());
    await userEvent.click(screen.getByRole('checkbox', { name: 'Atașează locația fotografiei' }));
    await send();
    await screen.findByText('Fotografiile au fost trimise.');
    expect(completeBodies[0]).toMatchObject({ location: { lon: 25.5, lat: 45.4 } });
  });

  it('cu bifă dar fără GPS în fotografie, trimite location null și anunță', async () => {
    happyApi();
    gps.mockResolvedValue(undefined);
    show();
    await choose(image());
    await userEvent.click(screen.getByRole('checkbox', { name: 'Atașează locația fotografiei' }));
    await send();
    await screen.findByText(/nu conține locație/);
    expect(completeBodies[0]).toMatchObject({ location: null });
  });

  it('arată progresul fiecărui fișier', async () => {
    happyApi();
    show();
    await choose(image('a.jpg'), image('b.png', 'image/png'));
    await send();
    await waitFor(() => expect(screen.getAllByText('100%')).toHaveLength(2));
    for (const bar of screen.getAllByRole('progressbar')) {
      expect(bar).toHaveAttribute('value', '100');
    }
    expect(screen.getByRole('progressbar', { name: 'Încărcare a.jpg' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Încărcare b.png' })).toBeInTheDocument();
  });

  it('arată procentul în timpul încărcării', async () => {
    happyApi();
    holdPut = true;
    show();
    await choose(image());
    await send();
    expect(await screen.findByText('50%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '50');
    expect(screen.getByRole('button', { name: 'Se încarcă…' })).toBeDisabled();
  });

  it('verifică local tipul și mărimea, fără nicio cerere', async () => {
    happyApi();
    show();
    await choose(
      image('mare.jpg', 'image/jpeg', 20 * 1024 * 1024 + 1),
      image('doc.gif', 'image/gif'),
    );
    expect(await screen.findByText('Fotografia are peste 20 MB.')).toBeInTheDocument();
    expect(screen.getByText(/Tipul fișierului nu e acceptat/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Încarcă' })).toBeDisabled();
    expect(uploadBodies).toHaveLength(0);
  });

  it('acceptă cel mult 5 fotografii', async () => {
    show();
    await choose(...Array.from({ length: 7 }, (_, i) => image(`p${i}.jpg`)));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByRole('alert')).toHaveTextContent('cel mult 5 fotografii');
  });

  it.each([
    [413, 'file_too_large', 'Fotografia are peste 20 MB.'],
    [415, 'unsupported_media_type', 'Tipul fișierului nu e acceptat'],
    [429, 'rate_limited', 'limita de 30 de fotografii pe zi'],
    [403, 'email_not_verified', 'Confirmă adresa de e-mail'],
    [401, 'unauthorized', 'Intră în cont'],
  ])('afișează eroarea %i %s', async (status, code, text) => {
    server.use(http.post(api('/uploads'), () => error(code, status)));
    show();
    await choose(image());
    await send();
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(puts).toHaveLength(0);
  });

  it('la 429 oprește restul lotului', async () => {
    let calls = 0;
    server.use(
      http.post(api('/uploads'), () => {
        calls += 1;
        return error('rate_limited', 429);
      }),
    );
    show();
    await choose(image('a.jpg'), image('b.jpg'));
    await send();
    await screen.findByRole('alert');
    expect(calls).toBe(1);
  });

  it('o eroare la PUT e afișată și fotografia poate fi reîncercată', async () => {
    happyApi();
    putStatus = 500;
    show();
    await choose(image());
    await send();
    expect(await screen.findByRole('alert')).toHaveTextContent('nu a putut fi încărcată');
    expect(completeBodies).toHaveLength(0);
    putStatus = 200;
    await send();
    await screen.findByText('Fotografiile au fost trimise.');
    expect(completeBodies).toHaveLength(1);
  });

  it('PUT cu 413 arată „peste 20 MB”', async () => {
    happyApi();
    putStatus = 413;
    show();
    await choose(image());
    await send();
    expect(await screen.findByRole('alert')).toHaveTextContent('peste 20 MB');
  });

  it('are sugestia pentru textul alternativ și merge în engleză', async () => {
    show('en');
    await userEvent.upload(screen.getByLabelText('Choose photos'), image());
    const item = screen.getByRole('listitem');
    expect(
      within(item).getByText(
        'Briefly describe what is in the picture, for people who cannot see it.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload' })).toBeInTheDocument();
  });

  it('textul alternativ în română', async () => {
    show();
    await choose(image());
    expect(
      screen.getByText('Descrie pe scurt ce se vede, pentru cine nu vede imaginea.'),
    ).toBeInTheDocument();
  });
});
