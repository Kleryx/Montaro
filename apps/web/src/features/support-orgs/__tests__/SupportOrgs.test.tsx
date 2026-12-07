import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import en from '../../../../../../packages/i18n/locales/en/support-orgs.json';
import ro from '../../../../../../packages/i18n/locales/ro/support-orgs.json';
import { type Organization, parseOrganizations } from '../schema';
import { SupportOrgs } from '../SupportOrgs';

const NOW = new Date('2026-12-07T00:00:00Z');
const GOOD = {
  name: 'Salvamont Exemplu',
  type: 'salvamont',
  website: 'https://salvamont.example.ro',
  donation_url: 'https://salvamont.example.ro/doneaza',
  area_ids: [],
  verified_at: '2026-06-01',
  verified_by: 'claude',
  source: 'https://salvamont.example.ro/despre',
};

function mount(organizations: Organization[], locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={{ common, 'support-orgs': locale === 'ro' ? ro : en }}
    >
      <SupportOrgs organizations={organizations} />
    </NextIntlClientProvider>,
  );
}

describe('validatorul organizațiilor', () => {
  it('acceptă o intrare corectă', () => {
    expect(parseOrganizations({ organizations: [GOOD] }, NOW)).toHaveLength(1);
  });

  it('respinge un URL fără https', () => {
    const bad = { ...GOOD, website: 'http://salvamont.example.ro' };
    expect(() => parseOrganizations({ organizations: [bad] }, NOW)).toThrow();
    const badDonation = { ...GOOD, donation_url: 'http://x.ro' };
    expect(() => parseOrganizations({ organizations: [badDonation] }, NOW)).toThrow();
  });

  it('respinge verificarea mai veche de un an', () => {
    const old = { ...GOOD, verified_at: '2025-11-01' };
    expect(() => parseOrganizations({ organizations: [old] }, NOW)).toThrow(/expirat/);
  });

  it('respinge verificarea din viitor și câmpurile lipsă', () => {
    expect(() =>
      parseOrganizations({ organizations: [{ ...GOOD, verified_at: '2027-05-01' }] }, NOW),
    ).toThrow(/viitor/);
    const withoutSource: Record<string, unknown> = { ...GOOD };
    delete withoutSource.source;
    expect(() => parseOrganizations({ organizations: [withoutSource] }, NOW)).toThrow();
  });

  it('un tip necunoscut e respins', () => {
    expect(() => parseOrganizations({ organizations: [{ ...GOOD, type: 'altceva' }] }, NOW)).toThrow();
  });

  it('fișierul real e valid', () => {
    const file = path.join(__dirname, '../../../../../../content/organizatii.yaml');
    const parsed = parseOrganizations(parse(readFileSync(file, 'utf-8')) as unknown);
    expect(Array.isArray(parsed)).toBe(true);
  });
});

describe('pagina /support', () => {
  it('lista goală arată mesajul și textul fix', () => {
    mount([]);
    expect(screen.getByText(ro.empty)).toBeInTheDocument();
    expect(screen.getByText(ro.notice)).toBeInTheDocument();
  });

  it('textul fix e și în engleză', () => {
    mount([], 'en');
    expect(screen.getByText(en.notice)).toBeInTheDocument();
  });

  it('grupează pe tip și arată linkurile oficiale', () => {
    const club = { ...GOOD, name: 'Club Alpin', type: 'club', donation_url: undefined } as Organization;
    mount([GOOD as Organization, club]);
    const group = screen.getByRole('region', { name: ro.types.salvamont });
    expect(within(group).getByText('Salvamont Exemplu')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: ro.types.club })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: ro.types.park })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: new RegExp(ro.donate) })).toHaveLength(1);
  });

  it('linkurile se deschid în pagină nouă, cu rel="noopener"', () => {
    mount([GOOD as Organization]);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
      expect(link.getAttribute('href')).toMatch(/^https:\/\//);
    }
  });
});
