'use client';

import { Select, Switch } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { type ReactNode, useMemo } from 'react';

import { usePlannerStore } from '@/features/planner/store';
import { splitDuration } from '@/features/trail-page/format';

import { daysOf, type Figures, type Stage, stagesOf } from './stages';

/** The sleep the user can choose, in minutes: from 3 to 12 hours, by half hours. */
const SLEEP_CHOICES = Array.from({ length: 19 }, (_, index) => 180 + index * 30);

const ICON = {
  viewBox: '0 0 24 24',
  width: 18,
  height: 18,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

const ICONS = {
  moving: <path d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />,
  ascent: <path d="M4 18 11 8l4 5 5-7M15.5 6H20v4.5" />,
  descent: <path d="m4 6 7 10 4-5 5 7M15.5 18H20v-4.5" />,
  sleep: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z" />,
} as const;

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg {...ICON} aria-hidden="true" className="shrink-0 text-text-muted">
      {ICONS[name]}
    </svg>
  );
}

function useFigures() {
  const t = useTranslations('planner-stages');
  const format = useFormatter();
  const time = (seconds: number | null) => {
    if (seconds === null) return t('unknown');
    const { hours, minutes } = splitDuration(seconds);
    if (hours === 0) return t('minutes', { minutes });
    return minutes === 0 ? t('hours', { hours }) : t('hoursMinutes', { hours, minutes });
  };
  const metres = (value: number | null) =>
    value === null ? t('unknown') : t('metres', { value: format.number(Math.round(value)) });
  return { time, metres };
}

function Figure({ icon, label, children }: { icon: keyof typeof ICONS; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <span className="mt-0.5 inline-flex">
        <Icon name={icon} />
      </span>
      <div className="min-w-0">
        <dt className="text-xs text-text-muted">{label}</dt>
        <dd className="text-sm font-semibold tabular-nums">{children}</dd>
      </div>
    </div>
  );
}

function Walk({ figures }: { figures: Figures }) {
  const t = useTranslations('planner-stages');
  const { time, metres } = useFigures();
  return (
    <>
      <Figure icon="moving" label={t('moving')}>
        {time(figures.moving_s)}
      </Figure>
      <Figure icon="ascent" label={t('ascent')}>
        {metres(figures.ascent_m)}
      </Figure>
      <Figure icon="descent" label={t('descent')}>
        {metres(figures.descent_m)}
      </Figure>
    </>
  );
}

function StageItem({ stage }: { stage: Stage }) {
  const t = useTranslations('planner-stages');
  const { time } = useFigures();
  const setNight = usePlannerStore((state) => state.setNight);
  const { night, to } = stage;
  // A saved value that is not in the list stays selectable, so opening a plan never changes it.
  const choices =
    night?.sleep_min != null && !SLEEP_CHOICES.includes(night.sleep_min)
      ? [...SLEEP_CHOICES, night.sleep_min].sort((a, b) => a - b)
      : SLEEP_CHOICES;

  return (
    <li className="flex flex-col gap-3 p-3" data-stage={stage.index + 1}>
      <h4 className="font-semibold">
        {t('stage', { n: stage.index + 1, from: stage.from, to: stage.to })}
      </h4>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-3">
        <Walk figures={stage} />
        <Figure icon="sleep" label={t('sleep')}>
          {night ? time(night.sleep_min === null ? null : night.sleep_min * 60) : t('noNight')}
        </Figure>
      </dl>
      <Switch
        label={t('sleepHere', { to })}
        checked={night !== null}
        onCheckedChange={(checked) => setNight(stage.endId, checked ? { sleep_min: null } : null)}
      />
      {night ? (
        <Select
          label={t('sleepChoice')}
          value={night.sleep_min === null ? '' : String(night.sleep_min)}
          onValueChange={(value) =>
            setNight(stage.endId, { ...night, sleep_min: value === '' ? null : Number(value) })
          }
          options={[
            { value: '', label: t('unknown') },
            ...choices.map((minutes) => ({ value: String(minutes), label: time(minutes * 60) })),
          ]}
        />
      ) : null}
    </li>
  );
}

/**
 * Slot of the planner panel (#1420): the route split in stages (from each point to the next) and
 * days (a day ends where the user sleeps), each with the walking time, the climb, the descent and
 * the sleep. It takes no props and reads `usePlannerStore`.
 */
export function PlannerStages() {
  const t = useTranslations('planner-stages');
  const waypoints = usePlannerStore((state) => state.waypoints);
  const route = usePlannerStore((state) => state.route);
  const days = useMemo(() => daysOf(stagesOf(waypoints, route)), [waypoints, route]);

  return (
    <section aria-labelledby="planner-stages-title" className="space-y-3">
      <h2 id="planner-stages-title" className="text-lg font-semibold">
        {t('title')}
      </h2>
      {days.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <>
          <p className="text-sm text-text-muted">{t('hint')}</p>
          <ol className="space-y-3">
            {days.map((day) => (
              <li
                key={day.number}
                className="overflow-hidden rounded-lg border border-border bg-surface"
                data-day={day.number}
              >
                <div className="space-y-2 bg-surface-muted p-3">
                  <h3 className="font-bold">
                    {t('day', { n: day.number })}
                    <span className="font-medium text-text-muted">
                      {' · '}
                      {t('stageCount', { count: day.stages.length })}
                    </span>
                  </h3>
                  {day.stages.length > 1 ? (
                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <Walk figures={day} />
                    </dl>
                  ) : null}
                </div>
                <ol className="divide-y divide-border">
                  {day.stages.map((stage) => (
                    <StageItem key={stage.endId} stage={stage} />
                  ))}
                </ol>
              </li>
            ))}
          </ol>
          <p className="text-sm text-text-muted">{t('note')}</p>
        </>
      )}
    </section>
  );
}
