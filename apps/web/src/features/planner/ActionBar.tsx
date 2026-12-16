'use client';

import { Button } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { usePlannerStore } from './store';

/**
 * Undo, redo, reverse and clear; below the map, so a thumb reaches them on a phone. On a phone
 * they share the width in two columns; from `sm` they sit on one row, all the same size (#639).
 */
export function ActionBar() {
  const t = useTranslations('planner');
  const canUndo = usePlannerStore((state) => state.past.length > 0);
  const canRedo = usePlannerStore((state) => state.future.length > 0);
  const count = usePlannerStore((state) => state.waypoints.length);
  const camps = usePlannerStore((state) => state.camps.length);
  const { undo, redo, reverse, clear } = usePlannerStore.getState();

  return (
    <div role="toolbar" aria-label={t('actions.label')} className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      <Button
        variant="secondary"
        disabled={!canUndo}
        aria-keyshortcuts="Control+Z Meta+Z"
        onClick={undo}
      >
        {t('actions.undo')}
      </Button>
      <Button
        variant="secondary"
        disabled={!canRedo}
        aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
        onClick={redo}
      >
        {t('actions.redo')}
      </Button>
      <Button variant="secondary" disabled={count < 2} onClick={reverse}>
        {t('actions.reverse')}
      </Button>
      <Button variant="secondary" disabled={count === 0 && camps === 0} onClick={clear}>
        {t('actions.clear')}
      </Button>
    </div>
  );
}
