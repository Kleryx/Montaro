import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { FULL } from '@/features/trail-page/__tests__/fixtures';

import { TrailCardLink } from '../TrailCardLink';

describe('TrailCardLink', () => {
  it('links to the card page in both languages', () => {
    for (const [locale, name, href] of [
      ['ro', 'Cartonaș de tipărit', '/trails/bucegi-cabana-exemplu/card'],
      ['en', 'Printable card', '/en/trails/bucegi-cabana-exemplu/card'],
    ] as const) {
      const { unmount } = render(
        <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
          <TrailCardLink trail={FULL} />
        </NextIntlClientProvider>,
      );
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
      unmount();
    }
  });
});
