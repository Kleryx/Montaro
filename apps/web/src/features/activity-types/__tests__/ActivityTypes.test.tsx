import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import activityTypesEn from '../../../../../../packages/i18n/locales/en/activity-types.json';
import activityTypesRo from '../../../../../../packages/i18n/locales/ro/activity-types.json';
import { ACTIVITY_TYPES, ActivityIcon, activityLabel } from '..';
import { ACTIVITIES } from '../../explore-filters/filters';

describe('activity types', () => {
  it('covers exactly the activities of the API', () => {
    expect([...ACTIVITY_TYPES]).toEqual([...ACTIVITIES]);
  });

  it.each(ACTIVITY_TYPES)('names %s in Romanian and English', (type) => {
    expect(activityLabel(type, 'ro')).toBe(activityTypesRo[type]);
    expect(activityLabel(type, 'en')).toBe(activityTypesEn[type]);
    expect(activityLabel(type, 'ro')).not.toBe('');
  });

  it.each(ACTIVITY_TYPES)('draws a decorative icon for %s', (type) => {
    const { container } = render(<ActivityIcon type={type} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg?.children.length).toBeGreaterThan(0);
  });
});
