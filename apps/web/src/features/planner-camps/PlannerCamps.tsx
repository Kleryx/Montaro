'use client';

import { Button, Select } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { usePlannerStore } from '@/features/planner/store';
import { CAMP_KINDS, type CampKind, MAX_CAMPS } from '@/features/planner/types';

import { CampIcon } from './CampIcon';

function isKind(value: string): value is CampKind {
  return (CAMP_KINDS as readonly string[]).includes(value);
}

/**
 * Slot of the planner panel (#1424): the places to camp. A kind is chosen here, then the next
 * press on the map puts it; the list changes the kind or removes one.
 */
export function PlannerCamps() {
  const t = useTranslations('planner-trip');
  const camps = usePlannerStore((state) => state.camps);
  const placing = usePlannerStore((state) => state.placing);
  const { setPlacing, setCampKind, removeCamp } = usePlannerStore.getState();
  const full = camps.length >= MAX_CAMPS;

  // Escape gives up placing, and so does leaving the page.
  useEffect(() => {
    if (!placing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') usePlannerStore.getState().setPlacing(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [placing]);
  useEffect(() => () => usePlannerStore.getState().setPlacing(null), []);

  return (
    <section aria-labelledby="planner-camps-title" className="space-y-3">
      <h2 id="planner-camps-title" className="text-lg font-semibold">
        {t('camps.title')}
      </h2>
      <p className="text-sm text-text-muted">{t('camps.hint')}</p>
      <div role="group" aria-label={t('camps.choose')} className="grid grid-cols-3 gap-2">
        {CAMP_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={placing === kind}
            disabled={full}
            onClick={() => setPlacing(placing === kind ? null : kind)}
            className="flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-border bg-surface p-2 text-sm font-medium transition-colors duration-150 hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-brand aria-pressed:bg-surface-muted motion-reduce:transition-none"
          >
            <span className="rounded-full bg-white p-1">
              <CampIcon kind={kind} />
            </span>
            {t(`camps.kind.${kind}`)}
          </button>
        ))}
      </div>
      <p role="status" className="text-sm font-medium empty:hidden">
        {full
          ? t('camps.full', { max: MAX_CAMPS })
          : placing
            ? t('camps.placing', { kind: t(`camps.kind.${placing}`) })
            : null}
      </p>
      {camps.length > 0 ? (
        <ul
          aria-label={t('camps.list')}
          className="divide-y divide-border rounded-lg border border-border"
        >
          {camps.map((camp, index) => (
            <li key={camp.id} className="flex items-center gap-3 p-3">
              <span className="rounded-full bg-white p-1">
                <CampIcon kind={camp.kind} />
              </span>
              <div className="min-w-0 flex-1">
                <Select
                  label={t('camps.kindOf', { n: index + 1 })}
                  hideLabel
                  value={camp.kind}
                  onValueChange={(value) => {
                    if (isKind(value)) setCampKind(camp.id, value);
                  }}
                  options={CAMP_KINDS.map((kind) => ({
                    value: kind,
                    label: t(`camps.kind.${kind}`),
                  }))}
                />
              </div>
              <Button
                variant="secondary"
                aria-label={t('camps.removeFor', { n: index + 1 })}
                onClick={() => removeCamp(camp.id)}
              >
                {t('remove')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-sm text-text-muted">{t('camps.rules')}</p>
    </section>
  );
}
