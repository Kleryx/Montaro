'use client';

import { Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { MapView } from '@/features/map';
import { LayerChoicesProvider, MapLayers } from '@/features/map-layers';
import { TerrainToggle } from '@/features/map-terrain';
import { PlannerCamps } from '@/features/planner-camps/PlannerCamps';
import { PlannerDaylight } from '@/features/planner-daylight/PlannerDaylight';
import { PlannerGpx } from '@/features/planner-gpx/PlannerGpx';
import { PlannerLoop } from '@/features/planner-loop/PlannerLoop';
import { MyPlansPanel } from '@/features/plans-list/MyPlansPanel';
import { PlannerSave } from '@/features/planner-save/PlannerSave';
import { PlannerStages } from '@/features/planner-stages/PlannerStages';
import { PlannerStats } from '@/features/planner-stats/PlannerStats';
import { PlannerStatsMarker } from '@/features/planner-stats/PlannerStatsMarker';
import { PlannerTrip } from '@/features/planner-trip/PlannerTrip';

import { ActionBar } from './ActionBar';
import { ActivityPicker } from './ActivityPicker';
import { PlannerGuide } from './PlannerGuide';
import { PlannerMap } from './PlannerMap';
import { RouteStatus } from './RouteStatus';
import { startRouting } from './scheduler';
import { usePlannerStore } from './store';
import { useFromTrail } from './useFromTrail';
import { WaypointList } from './WaypointList';

function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/** Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z and Ctrl+Y redo; text fields keep their own undo. */
function useHistoryShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditable(event.target)) return;
      const modifier = event.ctrlKey || event.metaKey;
      if (!modifier || event.altKey) return;
      const key = event.key.toLowerCase();
      const { undo, redo } = usePlannerStore.getState();
      if (key === 'z' && event.shiftKey) redo();
      else if (key === 'z') undo();
      else if (key === 'y' && event.ctrlKey && !event.shiftKey) redo();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

/** `/plan`: points on the map are joined on real trails; undo, redo, drag and a list for the keyboard. */
export function PlannerPage({ fromTrail = null }: { fromTrail?: string | null }) {
  const t = useTranslations('planner');
  const trail = useFromTrail(fromTrail);
  useHistoryShortcuts();
  useEffect(() => startRouting(), []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <PlannerGuide />
      </div>
      {trail.isLoading ? <p role="status">{t('fromTrail.loading')}</p> : null}
      {trail.isError ? <Callout variant="critical" title={t('fromTrail.error')} /> : null}
      {trail.noGeometry ? <Callout variant="warning" title={t('fromTrail.noGeometry')} /> : null}
      {/* The map is a little narrower than the panel's free space (#1274): the panel is wider. */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_26rem]">
        {/* The map in a card (#639): rounded corners, a border and the raised shadow of the tokens.
            On a large screen it stays in view (sticky) while the panel with the points scrolls. */}
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-2 shadow-raised sm:p-3 lg:sticky lg:top-[4.5rem] lg:self-start">
          <div className="h-[60vh] min-h-96 overflow-hidden rounded-md border border-border">
            {/* The same 3D, layers and legend as the Explore map (#1274). */}
            <MapView
              glass
              controls={
                <LayerChoicesProvider>
                  <MapLayers icon />
                  <TerrainToggle glass />
                </LayerChoicesProvider>
              }
            >
              <PlannerMap />
              <PlannerStatsMarker />
            </MapView>
          </div>
          <ActionBar />
        </div>
        <section aria-label={t('panelLabel')} className="space-y-4">
          <ActivityPicker />
          <RouteStatus />
          <WaypointList />
          <PlannerStats />
          <PlannerStages />
          <PlannerCamps />
          <PlannerTrip />
          <PlannerSave />
          <MyPlansPanel />
          <PlannerGpx />
          <PlannerDaylight />
          <PlannerLoop />
        </section>
      </div>
    </div>
  );
}
