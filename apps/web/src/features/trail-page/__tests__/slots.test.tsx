import { describe, expect, it } from 'vitest';

import { AreaRulesSection } from '@/features/trail-area-rules/AreaRulesSection';
import { PreDepartureCard } from '@/features/pre-departure/PreDepartureCard';
import { SendToDeviceButton } from '@/features/device-send/SendToDeviceButton';
import { TransitSection } from '@/features/trail-transit/TransitSection';
import { WarningsSection } from '@/features/trail-warnings/WarningsSection';

import { FULL } from './fixtures';

const TRAIL_SLOTS = {
  PreDepartureCard,
  WarningsSection,
  TransitSection,
  AreaRulesSection,
  SendToDeviceButton,
  MarkingReportButton,
};

describe('sloturile paginii de traseu', () => {
  it('toate cele 5 sloturi cu traseu întorc null', () => {
    expect(Object.keys(TRAIL_SLOTS)).toHaveLength(5);
    for (const [name, slot] of Object.entries(TRAIL_SLOTS)) {
      expect(slot({ trail: FULL }), name).toBeNull();
    }
  });
});
