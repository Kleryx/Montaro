import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enFilters from '../../../../../../packages/i18n/locales/en/explore-filters.json';
import roFilters from '../../../../../../packages/i18n/locales/ro/explore-filters.json';
import { FamilyDogFilters } from '../FamilyDogFilters';
import { applyFilters, countActive, EMPTY_FILTERS, parseFilters } from '../filters';

let current = new URLSearchParams();
const replace = vi.fn();

vi.mock('next/navigation', () => ({ useSearchParams: () => current }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/explore',
  useRouter: () => ({ replace }),
}));

function mount(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={{ 'explore-filters': locale === 'ro' ? roFilters : enFilters }}
    >
      <FamilyDogFilters />
    </NextIntlClientProvider>,
  );
}

const lastUrl = () => replace.mock.calls.at(-1)?.[0] as string;

beforeEach(() => {
  replace.mockClear();
  current = new URLSearchParams('bbox=25.3,45.3,25.6,45.5');
});

describe('FamilyDogFilters', () => {
  it('comutatorul pentru familii scrie family=true în URL, cu bbox păstrat', async () => {
    mount();
    await userEvent.setup().click(screen.getByRole('switch', { name: /Pentru familii/ }));
    expect(lastUrl()).toBe('/explore?bbox=25.3%2C45.3%2C25.6%2C45.5&family=true');
  });

  it('comutatorul „Cu câinele” scrie dog=allowed în URL', async () => {
    mount();
    await userEvent.setup().click(screen.getByRole('switch', { name: 'Cu câinele' }));
    expect(lastUrl()).toBe('/explore?bbox=25.3%2C45.3%2C25.6%2C45.5&dog=allowed');
  });

  it('comutatorul de accesibilitate scrie wheelchair=true în URL', async () => {
    mount();
    await userEvent
      .setup()
      .click(screen.getByRole('switch', { name: 'Accesibil cu scaun rulant (după datele OSM)' }));
    expect(lastUrl()).toBe('/explore?bbox=25.3%2C45.3%2C25.6%2C45.5&wheelchair=true');
  });

  it('comutatorul de accesibilitate există și în engleză', () => {
    mount('en');
    expect(
      screen.getByRole('switch', { name: 'Wheelchair accessible (from OSM data)' }),
    ).toBeInTheDocument();
  });

  it('restaurează starea din URL și o dezactivare scoate parametrul', async () => {
    current = new URLSearchParams('family=true&dog=allowed');
    mount();
    expect(screen.getByRole('switch', { name: /Pentru familii/ })).toBeChecked();
    const dog = screen.getByRole('switch', { name: 'Cu câinele' });
    expect(dog).toBeChecked();
    await userEvent.setup().click(dog);
    expect(lastUrl()).toBe('/explore?family=true');
  });

  it('butonul de informații listează criteriile și avertismentul', async () => {
    const user = userEvent.setup();
    mount();
    const button = screen.getByRole('button', { name: 'Criteriile pentru familii' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    for (const text of [
      'lungime de cel mult 8 km',
      'urcare de cel mult 400 m',
      'dificultate tehnică T1 sau T2',
      'efort ușor sau mediu',
      'traseele cu o valoare necunoscută sunt excluse',
    ]) {
      expect(screen.getByText(text)).toBeVisible();
    }
    expect(
      screen.getAllByText('Nu e o garanție. Verifică tu traseul și condițiile.')[0],
    ).toBeVisible();
  });

  it('butonul de informații pentru câine funcționează cu tastatura', async () => {
    const user = userEvent.setup();
    mount();
    screen.getByRole('button', { name: 'Criteriile pentru drumeții cu câinele' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByText('se folosesc doar etichetele dog din OpenStreetMap')).toBeVisible();
  });

  it('textele există și în engleză, fără termenul „sigur”', () => {
    mount('en');
    expect(screen.getByRole('switch', { name: 'For families (objective criteria)' })).toBeVisible();
    expect(screen.getByRole('switch', { name: 'With a dog' })).toBeVisible();
    expect(JSON.stringify(roFilters.family) + JSON.stringify(roFilters.dog)).not.toMatch(/sigur/i);
    expect(enFilters.disclaimer).toBe(
      'This is not a guarantee. Check the trail and conditions yourself.',
    );
  });
});

describe('parametrii family și dog', () => {
  it('se citesc din URL, se scriu înapoi și se numără ca filtre', () => {
    const filters = parseFilters(new URLSearchParams('family=true&dog=allowed'));
    expect(filters).toMatchObject({ family: true, dogAllowed: true });
    expect(applyFilters(new URLSearchParams(), filters).toString()).toBe('family=true&dog=allowed');
    expect(countActive(filters)).toBe(2);
    expect(applyFilters(new URLSearchParams('dog=allowed'), EMPTY_FILTERS).toString()).toBe('');
  });

  it('parametrul wheelchair se citește, se scrie și se numără', () => {
    const filters = parseFilters(new URLSearchParams('wheelchair=true'));
    expect(filters.wheelchair).toBe(true);
    expect(applyFilters(new URLSearchParams(), filters).toString()).toBe('wheelchair=true');
    expect(countActive(filters)).toBe(1);
    expect(parseFilters(new URLSearchParams('wheelchair=da')).wheelchair).toBe(false);
  });

  it('valorile invalide sunt ignorate', () => {
    expect(parseFilters(new URLSearchParams('family=da&dog=forbidden'))).toMatchObject({
      family: false,
      dogAllowed: false,
    });
  });
});
