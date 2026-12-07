import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps, ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import enLegal from '../../../../../../packages/i18n/locales/en/legal.json';
import roLegal from '../../../../../../packages/i18n/locales/ro/legal.json';
import { Footer } from '@/components/Footer';

import { loadLegalDocument } from '../documents';
import { LegalDocument } from '../LegalDocument';
import { renderMarkdown } from '../markdown';
import { parseLegalSource } from '../parse';
import { STORAGE_ENTRIES } from '../storage';
import { isLegalDoc, LEGAL_DOCS, TERMS_VERSION } from '../version';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

function renderIn(locale: 'ro' | 'en', ui: ReactElement) {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={{ legal: locale === 'ro' ? roLegal : enLegal }}
    >
      {ui}
    </NextIntlClientProvider>,
  );
}

describe.each(['ro', 'en'] as const)('legal pages (%s)', (locale) => {
  it.each(LEGAL_DOCS)('renders %s with the draft banner', (slug) => {
    const document = loadLegalDocument(slug, locale);
    renderIn(locale, <LegalDocument slug={slug} document={document} />);
    expect(
      screen.getByRole('heading', { level: 1, name: document.meta.title }),
    ).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(
      locale === 'ro'
        ? 'Document în curs de redactare juridică'
        : 'Document being drafted by legal',
    );
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(1);
  });

  it('has no banner once the document is approved', () => {
    const approved = parseLegalSource(
      '---\ntitle: T\nversion: "2"\nstatus: approved\neffective_date: 2026-05-01\n---\n\n## S\n\ntext\n',
    );
    renderIn(locale, <LegalDocument slug="terms" document={approved} />);
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(screen.getByText(/2026-05-01/)).toBeInTheDocument();
  });

  it('lists every cookie and the local key prefix on the cookie page', () => {
    renderIn(
      locale,
      <LegalDocument slug="cookies" document={loadLegalDocument('cookies', locale)} />,
    );
    const table = screen.getByRole('table');
    for (const name of [
      'montaro_session',
      'montaro_csrf',
      'NEXT_LOCALE',
      'montaro_theme',
      'montaro.*',
    ]) {
      expect(within(table).getByRole('rowheader', { name })).toBeInTheDocument();
    }
    expect(within(table).getAllByRole('row')).toHaveLength(STORAGE_ENTRIES.length + 1);
    expect(
      screen.getByText(
        locale === 'ro'
          ? 'Montaro nu folosește cookie-uri de analiză sau de publicitate.'
          : 'Montaro does not use analytics or advertising cookies.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the table only on the cookie page', () => {
    renderIn(locale, <LegalDocument slug="terms" document={loadLegalDocument('terms', locale)} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('footer links the three pages, credits OpenStreetMap and shows the terms version', () => {
    renderIn(locale, <Footer />);
    const nav = screen.getByRole('navigation');
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual(['/legal/terms', '/legal/privacy', '/legal/cookies']);
    expect(screen.getByRole('link', { name: '© OpenStreetMap contributors' })).toHaveAttribute(
      'href',
      'https://www.openstreetmap.org/copyright',
    );
    expect(screen.getByText(new RegExp(`${TERMS_VERSION}$`))).toBeInTheDocument();
  });
});

describe('TERMS_VERSION', () => {
  it.each(['ro', 'en'])('matches the header of terms.%s.md', (locale) => {
    expect(loadLegalDocument('terms', locale).meta.version).toBe(TERMS_VERSION);
  });
});

describe('legal sources', () => {
  it.each(LEGAL_DOCS.flatMap((slug) => (['ro', 'en'] as const).map((l) => [slug, l] as const)))(
    '%s.%s.md has a complete header',
    (slug, locale) => {
      const { meta } = loadLegalDocument(slug, locale);
      expect(meta.title).not.toBe('');
      expect(['draft', 'approved']).toContain(meta.status);
      expect(meta.effectiveDate === null || /^\d{4}-\d{2}-\d{2}$/.test(meta.effectiveDate)).toBe(
        true,
      );
    },
  );

  it('rejects a document without a valid header', () => {
    expect(() => parseLegalSource('# no header')).toThrow();
    expect(() => parseLegalSource('---\ntitle: T\nversion: 1\nstatus: soon\n---\n')).toThrow();
  });

  it('knows which slugs exist', () => {
    expect(isLegalDoc('terms')).toBe(true);
    expect(isLegalDoc('../secret')).toBe(false);
  });
});

describe('renderMarkdown', () => {
  it('does not link unsafe URLs or interpret HTML', () => {
    const { container } = render(
      <div>
        {renderMarkdown(
          'Vezi [rău](javascript:alert(1)) și [bun](https://exemplu.ro) <script>x</script>',
        )}
      </div>,
    );
    expect(container.querySelectorAll('a')).toHaveLength(1);
    expect(container.querySelector('a')).toHaveAttribute('href', 'https://exemplu.ro');
    expect(container.querySelector('script')).toBeNull();
    expect(container).toHaveTextContent('<script>x</script>');
  });

  it('renders headings, lists and emphasis', () => {
    const { container } = render(
      <div>{renderMarkdown('## Titlu\n\n- unu\n- **doi**\n\n*text*')}</div>,
    );
    expect(container.querySelector('h2')).toHaveTextContent('Titlu');
    expect(container.querySelectorAll('li')).toHaveLength(2);
    expect(container.querySelector('strong')).toHaveTextContent('doi');
    expect(container.querySelector('em')).toHaveTextContent('text');
  });
});
