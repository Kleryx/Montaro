import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import common from '../../../../../packages/i18n/locales/ro/common.json';
import { BottomNav } from '../BottomNav';
import { HiddenOnExplore } from '../HiddenOnExplore';

let pathname = '/';

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => pathname,
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function mount(ui: ReactNode) {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ common }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  pathname = '/';
  delete document.documentElement.dataset.theme;
});

describe('navigarea pe ecranul hărții', () => {
  it('pe / bara plutește pe hartă ca sticlă, cu pagina curentă marcată', () => {
    mount(<BottomNav />);
    const nav = screen.getByTestId('bottom-nav');
    expect(nav).toHaveAttribute('data-glass-variant', 'control');
    expect(nav).toHaveClass('mt-glass', 'mt-glass-on-light', 'rounded-full');
    // Above the bottom edge, at every width (not md:hidden).
    expect(nav.parentElement?.className).toContain('bottom-[calc(28px');
    expect(nav).not.toHaveClass('md:hidden');
    expect(screen.getByRole('link', { name: 'Explorează' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('pe hartă întunecată sticla are textul deschis', () => {
    document.documentElement.dataset.theme = 'dark';
    mount(<BottomNav />);
    expect(screen.getByTestId('bottom-nav')).toHaveClass('mt-glass-on-dark');
  });

  it('pe celelalte pagini bara rămâne cea solidă de jos, doar pe telefon', () => {
    pathname = '/plan';
    mount(<BottomNav />);
    const nav = screen.getByTestId('bottom-nav');
    expect(nav).not.toHaveAttribute('data-glass-variant');
    expect(nav).toHaveClass('bg-surface', 'md:hidden');
    expect(screen.getByRole('link', { name: 'Planifică' })).toHaveAttribute('aria-current', 'page');
  });

  it('footer-ul lipsește pe hartă și apare pe celelalte pagini', () => {
    const { unmount } = mount(
      <HiddenOnExplore>
        <footer>subsol</footer>
      </HiddenOnExplore>,
    );
    expect(screen.queryByText('subsol')).not.toBeInTheDocument();
    unmount();
    pathname = '/safety';
    mount(
      <HiddenOnExplore>
        <footer>subsol</footer>
      </HiddenOnExplore>,
    );
    expect(screen.getByText('subsol')).toBeInTheDocument();
  });
});
