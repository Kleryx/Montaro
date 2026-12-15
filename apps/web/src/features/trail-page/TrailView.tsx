'use client';

import { useMemo } from 'react';

import { AssistantSection } from '@/features/trail-assistant/AssistantSection';
import { AccessibilitySection } from '@/features/trail-accessibility/AccessibilitySection';
import { AlertsBanner } from '@/features/trail-alerts/AlertsBanner';
import { TRAIL_ALERTS_ANCHOR, TrailAlertWarning } from '@/features/trail-page/TrailAlertWarning';
import { AreaRulesSection } from '@/features/trail-area-rules/AreaRulesSection';
import { AvalancheSection } from '@/features/trail-avalanche/AvalancheSection';
import { DaylightSection } from '@/features/trail-daylight/DaylightSection';
import { ExitsSection } from '@/features/trail-exits/ExitsSection';
import { GearSection } from '@/features/trail-gear/GearSection';
import { HazardPickProvider } from '@/features/hazards';
import { HazardsSection } from '@/features/trail-hazards/HazardsSection';
import { NarrativeSection } from '@/features/trail-narrative/NarrativeSection';
import { PhotosSection } from '@/features/trail-photos/PhotosSection';
import { PreDepartureCard } from '@/features/pre-departure/PreDepartureCard';
import { ProfileSection } from '@/features/trail-profile/ProfileSection';
import { QaSection } from '@/features/trail-qa/QaSection';
import { ReportsSection } from '@/features/trail-reports/ReportsSection';
import { ReviewsSection } from '@/features/trail-reviews/ReviewsSection';
import { RunningSection } from '@/features/trail-running/RunningSection';
import { SimilarSection } from '@/features/trail-similar/SimilarSection';
import { WarningsSection } from '@/features/trail-warnings/WarningsSection';
import { WeatherSection } from '@/features/trail-weather/WeatherSection';

import type { TrailDetail } from './api';
import { useTrailPage } from './context';
import { SafetyNote } from './States';
import { TrailActions } from './TrailActions';
import { TrailCover } from './TrailCover';
import { TrailHeader, TrailStats } from './TrailHeader';
import { PoiList, TrailRelations } from './TrailLists';
import { TrailDescription, TrailSource } from './TrailInfo';
import { TrailMap } from './TrailMap';
import { TrailNotes } from './TrailNotes';
import { TrailTabs } from './TrailTabs';

/**
 * The trail page. Always in view: the signpost header, the numbers, the alerts and the actions.
 * Below them the rest is split into groups (overview, conditions, safety, access, photos, reviews,
 * gear, more): a menu on the left on large screens, a row of tabs on small ones, and only the chosen
 * group in the middle, instead of one column many screens long. The map sits on the right on large
 * screens (narrower than before, and it stays in place), as a strip above everything on phones.
 */
export function TrailView({ trail }: { trail: TrailDetail }) {
  const { selectedPoi } = useTrailPage();
  // The page state changes on every pointer move over the map or the profile. These parts depend
  // only on the trail, so they keep the same elements and React skips rendering them again; only
  // the parts that read the page state themselves (map layers, profile, places, steps) do.
  const panels = useMemo(
    () => ({
      overview: (
        <>
          <TrailNotes trail={trail} />
          <TrailCover trail={trail} />
          <ProfileSection trail={trail} />
          <PoiList trail={trail} />
          <TrailDescription trail={trail} />
          <NarrativeSection trail={trail} />
          <TrailRelations trail={trail} />
        </>
      ),
      conditions: (
        <>
          <PreDepartureCard trail={trail} />
          <WeatherSection trail={trail} />
          <WarningsSection trail={trail} />
          <AvalancheSection trail={trail} />
          <DaylightSection trail={trail} />
        </>
      ),
      safety: (
        <>
          <HazardsSection trail={trail} />
          <ReportsSection trail={trail} />
          <ExitsSection trail={trail} />
          <AreaRulesSection trail={trail} />
        </>
      ),
      access: (
        <>
          <AccessibilitySection trail={trail} />
          <RunningSection trail={trail} />
        </>
      ),
      photos: <PhotosSection trail={trail} />,
      reviews: (
        <>
          <ReviewsSection trail={trail} />
          <QaSection trail={trail} />
          <AssistantSection trail={trail} />
        </>
      ),
      gear: <GearSection trail={trail} />,
      more: (
        <>
          <SimilarSection trail={trail} />
          <TrailSource trail={trail} />
        </>
      ),
    }),
    [trail],
  );
  const footer = useMemo(() => <SafetyNote />, []);
  const top = useMemo(
    () => (
      <>
        <TrailHeader trail={trail} />
        <TrailStats trail={trail} />
        <AlertsBanner trail={trail} />
        <TrailActions trail={trail} />
      </>
    ),
    [trail],
  );
  const map = useMemo(() => <TrailMap trail={trail} />, [trail]);
  // The hazard form (Safety tab) and the map share the report's place; it sticks to the trail (#1301).
  return (
    <HazardPickProvider line={trail.geometry?.coordinates ?? null}>
      <div className="flex flex-col gap-4">
        <TrailAlertWarning slug={trail.slug} href={`#${TRAIL_ALERTS_ANCHOR}`} />
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(20rem,34%)] lg:items-start lg:gap-8">
          <div className="-mx-4 h-[260px] md:mx-0 md:h-[340px] md:overflow-hidden md:rounded-card lg:sticky lg:top-[4.5rem] lg:order-2 lg:h-[calc(100dvh-6rem)]">
            {map}
          </div>
          <div className="flex min-w-0 flex-col gap-5 lg:order-1">
            {top}
            <TrailTabs
              focusPoi={selectedPoi}
              footer={footer}
              panels={panels}
            />
          </div>
        </div>
      </div>
    </HazardPickProvider>
  );
}
