import { describe, expect, it } from 'vitest';

import { AreaRulesSection } from '@/features/trail-area-rules/AreaRulesSection';
import { DaylightSection } from '@/features/trail-daylight/DaylightSection';
import { PreDepartureCard } from '@/features/pre-departure/PreDepartureCard';
import { ReportButton } from '@/features/trail-reports/ReportButton';
import { ReportsSection } from '@/features/trail-reports/ReportsSection';
import { SendToDeviceButton } from '@/features/device-send/SendToDeviceButton';
import { TransitSection } from '@/features/trail-transit/TransitSection';
import { WarningsSection } from '@/features/trail-warnings/WarningsSection';

import { FULL } from './fixtures';

const TRAIL_SLOTS = {
  PreDepartureCard,
  WarningsSection,
  DaylightSection,
  TransitSection,
  AreaRulesSection,
  ReportsSection,
  SendToDeviceButton,
  ReportButton,
};

describe('sloturile paginii de traseu', () => {
  it('toate cele 8 sloturi cu traseu întorc null', () => {
    expect(Object.keys(TRAIL_SLOTS)).toHaveLength(8);
    for (const [name, slot] of Object.entries(TRAIL_SLOTS)) {
      expect(slot({ trail: FULL }), name).toBeNull();
    }
  });
});
