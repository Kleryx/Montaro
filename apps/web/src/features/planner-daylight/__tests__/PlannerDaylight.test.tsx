import { act, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RouteResponse } from '@/features/planner/api';
import { resetPlanner, usePlannerStore } from '@/features/planner/store';
import { loadMessages } from '@/i18n/messages';

import { PlannerDaylight } from '../PlannerDaylight';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-06-21T09:00:00Z'));
  resetPlanner();
});
afterEach(() => vi.useRealTimers());

function route(durationS: number | null): RouteResponse {
  return {
    geometry: {
      type: 'LineString',
      coordinates: [
        [25.45, 45.4],
        [25.46, 45.41],
      ],
    },
    waypoints_snapped: [],
    stats: {
      length_m: 5000,
      ascent_m: 300,
      descent_m: 100,
      duration_s: durationS,
      min_ele_m: 1000,
      max_ele_m: 1400,
    },
    legs: [],
    surfaces: [],
    sac_scale: [],
    trails_used: [],
    attribution: [],
  };
}

function renderPlanner(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <PlannerDaylight />
    </NextIntlClientProvider>,
  );
}

const plan = (durationS: number | null) =>
  act(() => {
    usePlannerStore.setState({
      waypoints: [{ id: 'a', lon: 25.45, lat: 45.4 }],
      route: route(durationS),
    });
  });

describe('PlannerDaylight', () => {
  it('asks for a start point while the plan is empty', () => {
    renderPlanner();
    expect(
      screen.getByText('Adaugă un punct de start ca să vezi ora apusului.'),
    ).toBeInTheDocument();
  });

  it('uses tomorrow and 08:00 by default', () => {
    plan(14400);
    renderPlanner();
    expect(screen.getByLabelText('Data')).toHaveValue('2026-06-22');
    expect(screen.getByLabelText('Ora de plecare')).toHaveValue('08:00');
    expect(screen.getByText(/12:48/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('warns after sunset and near sunset, and recalculates on a time change', () => {
    plan(14400);
    renderPlanner();
    const time = screen.getByLabelText('Ora de plecare');
    fireEvent.change(time, { target: { value: '18:00' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/e după apus/);
    fireEvent.change(time, { target: { value: '16:00' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('note')).toHaveTextContent('Ia o lanternă frontală.');
  });

  it('says it cannot estimate the end without a route duration', () => {
    plan(null);
    renderPlanner();
    expect(screen.getByText('Nu putem estima finalul turei.')).toBeInTheDocument();
    expect(screen.getByText('Final estimat').nextElementSibling).toHaveTextContent(/necunoscut/);
  });

  it('follows the route when it changes', () => {
    plan(14400);
    renderPlanner();
    fireEvent.change(screen.getByLabelText('Ora de plecare'), { target: { value: '16:00' } });
    expect(screen.getByRole('note')).toBeInTheDocument();
    plan(3600);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('renders in English', () => {
    plan(14400);
    renderPlanner('en');
    expect(screen.getByText('Estimated finish')).toBeInTheDocument();
  });
});
