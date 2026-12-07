import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps, ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import enLearn from '../../../../../../packages/i18n/locales/en/learn.json';
import roLearn from '../../../../../../packages/i18n/locales/ro/learn.json';

import { GUIDE_SLUGS, loadGuide, parseGuide } from '../content';
import { GuideArticle } from '../GuideArticle';
import { LearnIndex } from '../LearnIndex';
import { localizeLinks } from '../markdown';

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
      messages={{ learn: locale === 'ro' ? roLearn : enLearn }}
    >
      {ui}
    </NextIntlClientProvider>,
  );
}

describe('/learn', () => {
  it('indexul listează cele 3 ghiduri cu titlu și descriere', () => {
    const guides = GUIDE_SLUGS.map((slug) => loadGuide(slug, 'ro'));
    renderIn('ro', <LearnIndex guides={guides} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Ghiduri' })).toBeInTheDocument();
    for (const guide of guides) {
      expect(screen.getByRole('link', { name: new RegExp(guide.title) })).toHaveAttribute(
        'href',
        `/learn/${guide.slug}`,
      );
      expect(screen.getByText(guide.description)).toBeInTheDocument();
    }
  });

  it('ghidul neverificat afișează banda, marcajele cu text și sursele', () => {
    renderIn('ro', <GuideArticle guide={loadGuide('marcaje', 'ro')} />);
    expect(screen.getByText('Ghid în curs de verificare de echipa Montaro')).toBeInTheDocument();
    expect(screen.getAllByText('bandă roșie').length).toBeGreaterThan(0);
    expect(screen.getByText('cruce albastră')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Surse' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /HG 77\/2003/ })).toHaveAttribute(
      'href',
      expect.stringContaining('hg-77-2003'),
    );
  });

  it('ghidul în engleză are titlul, banda și sursele în engleză', () => {
    renderIn('en', <GuideArticle guide={loadGuide('marcaje', 'en')} />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'How to read trail markings' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Guide being reviewed by the Montaro team')).toBeInTheDocument();
    expect(screen.getByText('red stripe')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sources' })).toBeInTheDocument();
  });

  it('ghidul verificat nu mai are banda și arată cine l-a verificat', () => {
    const guide = parseGuide(
      [
        '---',
        'title: "Test"',
        'description: "Descriere"',
        'lang: ro',
        'reviewed_by: "Ana Pop"',
        'reviewed_at: 2026-03-01',
        'sources:',
        '  - title: "Sursa"',
        '    url: "https://example.org/s"',
        '---',
        '',
        '## Secțiune',
        '',
        'Text.',
      ].join('\n'),
      'marcaje',
    );
    renderIn('ro', <GuideArticle guide={guide} />);
    expect(screen.queryByText('Ghid în curs de verificare de echipa Montaro')).toBeNull();
    expect(screen.getByText('Verificat de Ana Pop la 2026-03-01')).toBeInTheDocument();
  });

  it('linkurile interne primesc prefixul /en doar în engleză', () => {
    expect(localizeLinks('[a](/learn/marcaje)', 'en')).toBe('[a](/en/learn/marcaje)');
    expect(localizeLinks('[a](/learn/marcaje)', 'ro')).toBe('[a](/learn/marcaje)');
    expect(localizeLinks('[a](https://x.org)', 'en')).toBe('[a](https://x.org)');
  });
});
