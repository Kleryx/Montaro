'use client';

import { AssistantSection } from '@/features/trail-assistant/AssistantSection';
import { AccessibilitySection } from '@/features/trail-accessibility/AccessibilitySection';
import { AlertsBanner } from '@/features/trail-alerts/AlertsBanner';
import { AreaRulesSection } from '@/features/trail-area-rules/AreaRulesSection';
import { AvalancheSection } from '@/features/trail-avalanche/AvalancheSection';
import { DaylightSection } from '@/features/trail-daylight/DaylightSection';
import { ExitsSection } from '@/features/trail-exits/ExitsSection';
import { GearSection } from '@/features/trail-gear/GearSection';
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
import { TransitSection } from '@/features/trail-transit/TransitSection';
import { WarningsSection } from '@/features/trail-warnings/WarningsSection';
import { WeatherSection } from '@/features/trail-weather/WeatherSection';

import type { TrailDetail } from './api';
import { SafetyNote } from './States';
import { TrailActions } from './TrailActions';
import { TrailHeader, TrailStats } from './TrailHeader';
import { PoiList, TrailRelations } from './TrailLists';
import { TrailDescription, TrailSource } from './TrailInfo';
import { TrailMap } from './TrailMap';
import { TrailNotes } from './TrailNotes';

/** The trail page: map on top (left on desktop), content and sections in the given order. */
export function TrailView({ trail }: { trail: TrailDetail }) {
  return (
    <div className="flex flex-col gap-4 pb-40 md:grid md:grid-cols-2 md:items-start md:gap-6 md:pb-0">
      <div className="h-[40dvh] min-h-64 md:sticky md:top-4 md:order-2 md:h-[calc(100dvh-6rem)]">
        <TrailMap trail={trail} />
      </div>
      <div className="flex min-w-0 flex-col gap-6 md:order-1">
        <AlertsBanner trail={trail} />
        <TrailHeader trail={trail} />
        <TrailStats trail={trail} />
        <TrailNotes trail={trail} />
        <TrailActions trail={trail} />
        <TrailRelations trail={trail} />
        <PoiList trail={trail} />
        <TrailDescription trail={trail} />
        <PreDepartureCard trail={trail} />
        <ProfileSection trail={trail} />
        <WeatherSection trail={trail} />
        <WarningsSection trail={trail} />
        <AvalancheSection trail={trail} />
        <DaylightSection trail={trail} />
        <NarrativeSection trail={trail} />
        <AccessibilitySection trail={trail} />
        <RunningSection trail={trail} />
        <TransitSection trail={trail} />
        <ExitsSection trail={trail} />
        <AreaRulesSection trail={trail} />
        <HazardsSection trail={trail} />
        <ReportsSection trail={trail} />
        <PhotosSection trail={trail} />
        <ReviewsSection trail={trail} />
        <QaSection trail={trail} />
        <AssistantSection trail={trail} />
        <SimilarSection trail={trail} />
        <GearSection trail={trail} />
        <TrailSource trail={trail} />
        <SafetyNote />
      </div>
    </div>
  );
}
