import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

import activityTypesEn from '../../../../../../packages/i18n/locales/en/activity-types.json';
import activityTypesRo from '../../../../../../packages/i18n/locales/ro/activity-types.json';
import { ACTIVITY_TYPES, type ActivityType } from '../../activity-types';
import { ActivitySelector } from '../ActivitySelector';

// axe-core comes with @axe-core/playwright; it is not a direct dependency.
const requireFromHere = createRequire(import.meta.url);
const axe = createRequire(requireFromHere.resolve('@axe-core/playwright'))('axe-core') as {
  run: (root: Element, options: object) => Promise<{ violations: { id: string; help: string }[] }>;
};

function mount(value: ActivityType, onChange = vi.fn(), locale: 'ro' | 'en' = 'ro') {
  const messages = locale === 'ro' ? activityTypesRo : activityTypesEn;
  const view = render(
    <NextIntlClientProvider locale={locale} messages={{ 'activity-types': messages }}>
      <ActivitySelector value={value} onChange={onChange} />
    </NextIntlClientProvider>,
  );
  return { ...view, onChange };
}

describe('ActivitySelector', () => {
  it.each(ACTIVITY_TYPES)('sends %s when it is chosen', async (type) => {
    const { onChange } = mount(type === 'hiking' ? 'mtb' : 'hiking');
    await userEvent.click(screen.getByRole('radio', { name: activityTypesRo[type] }));
    expect(onChange).toHaveBeenCalledWith(type);
  });

  it.each(['ro', 'en'] as const)('shows icon and text for every type in %s', (locale) => {
    mount('hiking', vi.fn(), locale);
    const names = locale === 'ro' ? activityTypesRo : activityTypesEn;
    for (const type of ACTIVITY_TYPES) {
      const radio = screen.getByRole('radio', { name: names[type] });
      expect(radio.querySelector(`svg[data-activity-icon="${type}"]`)).not.toBeNull();
    }
  });

  it('marks the chosen activity', () => {
    mount('running');
    expect(screen.getByRole('radio', { name: 'Alergare' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Drumeție' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });

  it.each(['ski_touring', 'snowshoe', 'via_ferrata'] as const)('shows the note for %s', (type) => {
    mount(type);
    expect(screen.getByText(activityTypesRo.incompleteNote)).toBeInTheDocument();
  });

  it.each(['hiking', 'mtb', 'bicycle', 'running'] as const)('hides the note for %s', (type) => {
    mount(type);
    expect(screen.queryByText(activityTypesRo.incompleteNote)).toBeNull();
  });

  it('has no accessibility violations', async () => {
    const { container } = mount('via_ferrata');
    const { violations } = await axe.run(container, {});
    expect(violations).toEqual([]);
  });
});
