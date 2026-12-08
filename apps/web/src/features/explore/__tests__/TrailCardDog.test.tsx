import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import explore from '../../../../../../packages/i18n/locales/ro/explore.json';
import exploreFilters from '../../../../../../packages/i18n/locales/ro/explore-filters.json';
import type { TrailSummary } from '../api';
import { TrailCard } from '../TrailCard';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const BASE: TrailSummary = {
  id: '1',
  slug: 'traseu',
  name: 'Traseu',
  activity: 'hiking',
  length_m: 5000,
  ascent_m: 200,
  duration_s: 7200,
  effort: 1,
  start: null,
  areas: [],
};

function mount(dog_policy?: TrailSummary['dog_policy']) {
  render(
    <NextIntlClientProvider locale="ro" messages={{ explore, 'explore-filters': exploreFilters }}>
      <ul>
        <TrailCard trail={{ ...BASE, dog_policy }} />
      </ul>
    </NextIntlClientProvider>,
  );
}

describe('insigna pentru câini pe TrailCard', () => {
  it.each([
    ['forbidden', 'Câini: interzis'],
    ['leashed', 'Câini: în lesă'],
    ['unknown', 'Câini: necunoscut'],
  ] as const)('%s afișează „%s”', (policy, text) => {
    mount(policy);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('allowed nu afișează nicio insignă', () => {
    mount('allowed');
    expect(screen.queryByText(/Câini/)).not.toBeInTheDocument();
  });
});
