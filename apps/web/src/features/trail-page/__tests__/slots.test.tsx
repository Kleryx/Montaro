import { describe, expect, it } from 'vitest';

import { AccessibilitySection } from '@/features/trail-accessibility/AccessibilitySection';
import { AddToCollectionButton } from '@/features/collections/AddToCollectionButton';
import { AlertsBanner } from '@/features/trail-alerts/AlertsBanner';
import { AreaRulesSection } from '@/features/trail-area-rules/AreaRulesSection';
import { AssistantSection } from '@/features/trail-assistant/AssistantSection';
import { AvalancheSection } from '@/features/trail-avalanche/AvalancheSection';
import { DaylightSection } from '@/features/trail-daylight/DaylightSection';
import { ExitsSection } from '@/features/trail-exits/ExitsSection';
import { FlagButton } from '@/features/flag-content/FlagButton';
import { FlyoverButton } from '@/features/map-flyover/FlyoverButton';
import { GearSection } from '@/features/trail-gear/GearSection';
import { HazardsSection } from '@/features/trail-hazards/HazardsSection';
import { MarkingReportButton } from '@/features/marking-reports/MarkingReportButton';
import { NarrativeSection } from '@/features/trail-narrative/NarrativeSection';
import { OsmNoteButton } from '@/features/osm-note/OsmNoteButton';
import { PhotosSection } from '@/features/trail-photos/PhotosSection';
import { PreDepartureCard } from '@/features/pre-departure/PreDepartureCard';
import { ProfileSection } from '@/features/trail-profile/ProfileSection';
import { QaSection } from '@/features/trail-qa/QaSection';
import { ReportButton } from '@/features/trail-reports/ReportButton';
import { ReportsSection } from '@/features/trail-reports/ReportsSection';
import { ReviewsSection } from '@/features/trail-reviews/ReviewsSection';
import { RunningSection } from '@/features/trail-running/RunningSection';
import { SaveTrailButton } from '@/features/saved-trails/SaveTrailButton';
import { SendToDeviceButton } from '@/features/device-send/SendToDeviceButton';
import { SimilarSection } from '@/features/trail-similar/SimilarSection';
import { TrailCardLink } from '@/features/trail-card/TrailCardLink';
import { TransitSection } from '@/features/trail-transit/TransitSection';
import { VerificationBadge } from '@/features/trail-verification/VerificationBadge';
import { WarningsSection } from '@/features/trail-warnings/WarningsSection';
import { WeatherSection } from '@/features/trail-weather/WeatherSection';

import { FULL } from './fixtures';

const TRAIL_SLOTS = {
  AlertsBanner,
  PreDepartureCard,
  ProfileSection,
  WeatherSection,
  WarningsSection,
  AvalancheSection,
  DaylightSection,
  NarrativeSection,
  AccessibilitySection,
  RunningSection,
  TransitSection,
  ExitsSection,
  AreaRulesSection,
  HazardsSection,
  ReportsSection,
  PhotosSection,
  ReviewsSection,
  QaSection,
  AssistantSection,
  SimilarSection,
  GearSection,
  SaveTrailButton,
  AddToCollectionButton,
  SendToDeviceButton,
  TrailCardLink,
  ReportButton,
  OsmNoteButton,
  MarkingReportButton,
  FlyoverButton,
  VerificationBadge,
};

describe('sloturile paginii de traseu', () => {
  it('toate cele 30 de sloturi cu traseu întorc null', () => {
    expect(Object.keys(TRAIL_SLOTS)).toHaveLength(30);
    for (const [name, slot] of Object.entries(TRAIL_SLOTS)) {
      expect(slot({ trail: FULL }), name).toBeNull();
    }
  });

  it('FlagButton e exportat și întoarce null', () => {
    expect(FlagButton({ target: { type: 'trail', id: FULL.id } })).toBeNull();
  });
});
