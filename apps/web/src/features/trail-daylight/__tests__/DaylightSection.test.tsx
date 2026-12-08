import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { type Direction, TrailPageContext } from '@/features/trail-page/context';
import { loadMessages } from '@/i18n/messages';

import { assessDaylight, dayFromNow, zonedInstant } from '../daylight';
import { DaylightSection } from '../DaylightSection';

// Mid-summer: sunset near Bucegi is about 21:10 local time (UTC+3).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-06-21T09:00:00Z'));
});
afterEach(() => vi.useRealTimers());

function renderSection(
  options: { direction?: Direction; trail?: typeof FULL; locale?: 'ro' | 'en' } = {},
) {
  const { direction = 'forward', trail = FULL, locale = 'ro' } = options;
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <TrailPageContext.Provider
        value={{
          trail,
          direction,
          setDirection: () => undefined,
          highlightDistance: () => undefined,
          highlightedDistance: null,
        }}
      >
        <DaylightSection trail={trail} />
      </TrailPageContext.Provider>
    </NextIntlClientProvider>,
  );
}

const setTime = (value: string) =>
  fireEvent.change(screen.getByLabelText(/Ora de plecare|Departure time/), { target: { value } });

describe('DaylightSection', () => {
  it('uses today and 08:00 by default and shows the sun times and the estimated end', () => {
    renderSection();
    expect(screen.getByLabelText('Data')).toHaveValue('2026-06-21');
    expect(screen.getByLabelText('Ora de plecare')).toHaveValue('08:00');
    // 14 400 s × 1.2 = 4 h 48 min after 08:00.
    expect(screen.getByText(/12:48/)).toBeInTheDocument();
    expect(screen.getByText(/cu 20% timp pentru pauze/)).toBeInTheDocument();
    expect(screen.getByText('Răsărit')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('warns critically when the end is after sunset', () => {
    renderSection();
    setTime('18:00');
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/Finalul estimat \(22:48\) e după apus \(21:\d{2}\)\./);
    expect(alert).toHaveTextContent('Pleacă mai devreme sau alege o tură mai scurtă.');
  });

  it('warns when the end is less than an hour before sunset', () => {
    renderSection();
    setTime('16:00');
    expect(screen.getByRole('note')).toHaveTextContent(
      'Termini aproape de apus. Ia o lanternă frontală.',
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows no warning when there is time left', () => {
    renderSection();
    setTime('15:00');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('uses duration_reverse_s when the direction is reversed', () => {
    // Forward from 16:00 ends at 20:48 (near sunset); reversed, 9 000 s × 1.2 ends at 19:00.
    const forward = renderSection();
    setTime('16:00');
    expect(screen.getByText(/20:48/)).toBeInTheDocument();
    expect(screen.getByRole('note')).toBeInTheDocument();
    forward.unmount();

    renderSection({ direction: 'reverse' });
    setTime('16:00');
    expect(screen.getByText(/19:00/)).toBeInTheDocument();
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('recalculates at once when the date changes', () => {
    renderSection();
    setTime('16:00');
    expect(screen.getByRole('note')).toBeInTheDocument();
    const before = screen.getByText('Apus').nextElementSibling?.textContent;
    // 21 December: sunset is at about 16:30, so the end (20:48) is after it.
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-12-21' } });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Apus').nextElementSibling?.textContent).not.toBe(before);
  });

  it('says it cannot estimate the end when the duration is unknown', () => {
    renderSection({ trail: { ...FULL, duration_s: null } });
    expect(screen.getByText('Nu putem estima finalul turei.')).toBeInTheDocument();
    expect(screen.getByText('Final estimat').nextElementSibling).toHaveTextContent(/necunoscut/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows unknown when the trail has no start point', () => {
    renderSection({ trail: { ...FULL, start: null } });
    expect(screen.getByText('Apus').nextElementSibling).toHaveTextContent('necunoscut');
    expect(screen.getByText('Nu putem estima finalul turei.')).toBeInTheDocument();
  });

  it('renders in English', () => {
    renderSection({ locale: 'en' });
    setTime('18:00');
    expect(screen.getByRole('alert')).toHaveTextContent(/is after sunset/);
    expect(screen.getByText('Sunrise')).toBeInTheDocument();
  });

  it('never calls anything safe', () => {
    const { container } = renderSection();
    expect(container.textContent).not.toMatch(/sigur|garantat|fără pericol/i);
  });
});

describe('daylight helpers', () => {
  it('converts Bucharest wall-clock time to instants in winter and summer', () => {
    expect(zonedInstant('2026-01-15', '08:00')?.toISOString()).toBe('2026-01-15T06:00:00.000Z');
    expect(zonedInstant('2026-07-15', '08:00')?.toISOString()).toBe('2026-07-15T05:00:00.000Z');
    expect(zonedInstant('nope', '08:00')).toBeNull();
  });

  it('gives tomorrow in the Montaro time zone', () => {
    // 22:30 UTC on 21 June is already 22 June in Bucharest.
    expect(dayFromNow(0, new Date('2026-06-21T22:30:00Z'))).toBe('2026-06-22');
    expect(dayFromNow(1, new Date('2026-06-21T22:30:00Z'))).toBe('2026-06-23');
  });

  it('returns no assessment without a location', () => {
    expect(
      assessDaylight({ day: '2026-06-21', time: '08:00', lat: null, lon: null, durationS: 3600 }),
    ).toBeNull();
  });
});
