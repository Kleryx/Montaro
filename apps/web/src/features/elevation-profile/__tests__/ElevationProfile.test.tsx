import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import { loadMessages } from '@/i18n/messages';

import { ElevationProfile, type ElevationProfileProps } from '../ElevationProfile';

// 2 parts: samples 0-3 and 4-7 (a gap between 3 and 4), every 500 m.
const DISTANCES = [0, 500, 1000, 1500, 2000, 2500, 3000, 3500];
const ELEVATIONS = [1000, 1100, 1250, 1300, 1500, 1450, 1400, null];
const PARTS = [
  { start_index: 0, end_index: 3 },
  { start_index: 4, end_index: 7 },
];

function setup(props: Partial<ElevationProfileProps> = {}, locale: 'ro' | 'en' = 'ro') {
  const onCursorChange = vi.fn();
  const all: ElevationProfileProps = {
    distances: DISTANCES,
    elevations: ELEVATIONS,
    parts: PARTS,
    steepest: [{ start_m: 1000, end_m: 1500, grade_pct: 38.5 }],
    cursor: null,
    onCursorChange,
    ...props,
  };
  const view = render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <ElevationProfile {...all} />
    </NextIntlClientProvider>,
  );
  return { onCursorChange, ...view };
}

describe('ElevationProfile', () => {
  it('întrerupe linia la goluri: 2 porțiuni dau 2 subtraiecte', () => {
    setup();
    const d = screen.getByTestId('elevation-line').getAttribute('d') ?? '';
    expect(d.match(/M/g)).toHaveLength(2);
  });

  it('întrerupe linia și la o altitudine necunoscută, fără s-o inventeze', () => {
    setup({ parts: [{ start_index: 0, end_index: 7 }] });
    const d = screen.getByTestId('elevation-line').getAttribute('d') ?? '';
    // One run of 7 known samples (the last one is unknown and is not drawn).
    expect(d.match(/M/g)).toHaveLength(1);
    expect(d.split('L')).toHaveLength(7);
  });

  it('umbrește porțiunile abrupte cu eticheta pantei', () => {
    setup();
    expect(screen.getByTestId('steepest-section')).toHaveTextContent('+38,5%');
  });

  it('săgețile mută cursorul cu 1% din lungime', async () => {
    const { onCursorChange } = setup({ cursor: 1000 });
    const chart = screen.getByRole('slider');
    chart.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onCursorChange).toHaveBeenLastCalledWith(1035);
    await userEvent.keyboard('{ArrowLeft}');
    expect(onCursorChange).toHaveBeenLastCalledWith(965);
  });

  it('cursorul anunță distanța și altitudinea prin aria-live', () => {
    setup({ cursor: 1000 });
    const live = screen.getByTestId('cursor-readout');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveTextContent('Distanță 1,0 km, altitudine 1.250 m, pantă +');
  });

  it('altitudinea necunoscută se arată ca „necunoscut”, nu ca 0', () => {
    setup({ cursor: 3500 });
    const text = screen.getByTestId('cursor-readout').textContent ?? '';
    expect(text).toContain('altitudine necunoscut');
    expect(text).toContain('pantă necunoscut');
  });

  it('panta locală nu trece peste un gol', () => {
    // Index 4 starts the second part: its slope is computed only from samples 4..6.
    setup({ cursor: 2000 });
    expect(screen.getByTestId('cursor-readout')).toHaveTextContent('pantă -10%');
  });

  it('textele sunt în engleză când limba e en', () => {
    setup({ cursor: 3500 }, 'en');
    expect(screen.getByTestId('cursor-readout')).toHaveTextContent('elevation unknown');
    expect(screen.getByRole('button', { name: 'View as table' })).toBeInTheDocument();
  });

  it('tabelul alternativ are rânduri la 500 m', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Vezi ca tabel' }));
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(8);
    expect(rows[1]).toHaveTextContent('500 m');
    expect(rows[1]).toHaveTextContent('1.100 m');
    expect(rows[7]).toHaveTextContent('necunoscut');
  });

  it('fără altitudini cunoscute arată mesajul „necunoscut”, nu un grafic', () => {
    setup({
      elevations: [null, null],
      distances: [0, 20],
      parts: [{ start_index: 0, end_index: 1 }],
    });
    expect(screen.queryByTestId('elevation-chart')).not.toBeInTheDocument();
    expect(screen.getByText(/necunoscute/)).toBeInTheDocument();
  });
});
