'use client';

import { MarkingBadge, SegmentedControl, Select, Sheet, type SheetSnap, Switch } from '@montaro/ui';
import { Button, FilterChip } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { type RefObject, useEffect, useRef, useState } from 'react';

import { ActivitySelector } from './ActivitySelector';
import { AreaPicker } from './AreaPicker';
import { FamilyDogFilters } from './FamilyDogFilters';
import {
  ASCENT_MAX_M,
  ASCENT_STEP_M,
  DURATION_MAX_S,
  DURATION_STEP_S,
  EFFORTS,
  LENGTH_MAX_M,
  LENGTH_STEP_M,
  MARKING_COLORS,
  MARKING_SHAPES,
  SAC_SCALES,
  type SacScale,
  SORTS,
  type Sort,
} from './filters';
import { RangeField } from './RangeField';
import { SectionIcon, type SectionIconName } from './SectionIcons';
import { useTrailFilters } from './useTrailFilters';

const NO_LIMIT = 'any';

function toggle<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((v) => v !== item) : [...list, item];
}

function Section({
  icon,
  title,
  children,
}: {
  icon: SectionIconName;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4 shadow-sm">
      <h3 className="flex items-center gap-2 border-b-2 border-brand pb-2 text-base font-semibold text-brand">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-muted">
          <SectionIcon name={icon} />
        </span>
        <span className="flex-1">{title}</span>
        <span aria-hidden="true" className="flex gap-0.5">
          <span className="h-1.5 w-4 rounded-full bg-[#D7263D]" />
          <span className="h-1.5 w-4 rounded-full bg-[#1E5BB8]" />
          <span className="h-1.5 w-4 rounded-full bg-[#E8B400]" />
        </span>
      </h3>
      {children}
    </section>
  );
}

function Group({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2 border-0 p-0">
      <legend className="mb-1 text-sm font-medium text-text">{legend}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

function MarkingChip({
  marking,
  label,
  selected,
  onSelectedChange,
}: {
  marking: Parameters<typeof MarkingBadge>[0]['marking'];
  label: string;
  selected: boolean;
  onSelectedChange: (selected: boolean) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelectedChange(!selected)}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
        selected
          ? 'border-brand bg-surface-muted font-semibold ring-2 ring-brand'
          : 'border-border-strong bg-surface hover:bg-surface-muted'
      }`}
    >
      <MarkingBadge size="sm" marking={marking} label={label} />
      {selected ? <span aria-hidden="true">✓</span> : null}
    </button>
  );
}

/**
 * The filters of the Explore page. Every change goes to the URL; the page makes the requests.
 *
 * Not modal (#722), so the other map buttons stay usable: one click on another button closes the
 * filters and opens its own panel. Escape and the close button shut it and give the focus back to
 * `triggerRef`; a click outside shuts it too, without moving the focus.
 */
export function FiltersPanel({
  open,
  onOpenChange,
  triggerRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The button that opens the filters: it toggles them, so a click on it is not "outside". */
  triggerRef?: RefObject<HTMLElement | null>;
}) {
  const t = useTranslations('explore-filters');
  const format = useFormatter();
  const { filters, setFilters, reset, canSortByDistance, activeCount } = useTrailFilters();
  const [snap, setSnap] = useState<SheetSnap>(90);
  const [areaName, setAreaName] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // A click outside the panel closes it. The lists of the selects open in a portal, outside the
  // panel, and still count as inside.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const panel = bodyRef.current?.closest('[role="dialog"]');
      if (
        panel?.contains(target) ||
        triggerRef?.current?.contains(target) ||
        target.closest('[data-radix-popper-content-wrapper]')
      ) {
        return;
      }
      onOpenChange(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, onOpenChange, triggerRef]);

  const km = (m: number) => `${format.number(m / 1000)} km`;
  const meters = (m: number) => `${format.number(m)} m`;
  const hours = (s: number) => t('duration.hours', { value: format.number(s / 3600) });

  const lengthValue = [(filters.lengthMin ?? 0) / 1000, (filters.lengthMax ?? LENGTH_MAX_M) / 1000];
  const sorts = SORTS.filter((s) => s !== 'distance' || canSortByDistance);

  return (
    <Sheet
      title={t('title')}
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) triggerRef?.current?.focus();
      }}
      snap={snap}
      onSnapChange={setSnap}
      expandLabel={t('expand')}
      collapseLabel={t('collapse')}
      closeLabel={t('close')}
    >
      <div ref={bodyRef} className="flex flex-col gap-4 pt-2">
        <div className="flex items-center justify-between gap-2 rounded-lg bg-surface-muted px-4 py-2">
          <p role="status" className="text-sm font-medium text-text">
            {activeCount === 0 ? t('noneActive') : t('activeCount', { count: activeCount })}
          </p>
          <Button
            variant="secondary"
            type="button"
            onClick={reset}
            disabled={activeCount === 0}
          >
            {t('reset')}
          </Button>
        </div>

        <Section icon="activity" title={t('sections.activity')}>
          <ActivitySelector
            value={filters.activity}
            onChange={(activity) => setFilters({ activity })}
          />
        </Section>

        <Section icon="lengthDuration" title={t('sections.lengthDuration')}>
          <RangeField
            label={t('length.label')}
            min={0}
            max={LENGTH_MAX_M / 1000}
            step={LENGTH_STEP_M / 1000}
            value={lengthValue}
            formatValue={(v) => km(v * 1000)}
            onCommit={([low = 0, high = LENGTH_MAX_M / 1000]) =>
              setFilters({
                lengthMin: low > 0 ? low * 1000 : null,
                lengthMax: high < LENGTH_MAX_M / 1000 ? high * 1000 : null,
              })
            }
          />
          <RangeField
            label={t('duration.label')}
            min={0}
            max={DURATION_MAX_S / 3600}
            step={DURATION_STEP_S / 3600}
            value={[(filters.durationMax ?? DURATION_MAX_S) / 3600]}
            formatValue={(v) => hours(v * 3600)}
            onCommit={([value = DURATION_MAX_S / 3600]) =>
              setFilters({
                durationMax: value < DURATION_MAX_S / 3600 ? Math.round(value * 3600) : null,
              })
            }
          />
        </Section>

        <Section icon="ascent" title={t('sections.ascent')}>
          <RangeField
            label={t('ascent.label')}
            min={0}
            max={ASCENT_MAX_M}
            step={ASCENT_STEP_M}
            value={[filters.ascentMax ?? ASCENT_MAX_M]}
            formatValue={meters}
            onCommit={([value = ASCENT_MAX_M]) =>
              setFilters({ ascentMax: value < ASCENT_MAX_M ? value : null })
            }
          />
        </Section>

        <Section icon="effort" title={t('sections.effort')}>
          <Group legend={t('effort.label')}>
            {EFFORTS.map((effort) => (
              <FilterChip
                key={effort}
                level={effort}
                label={t(`effort.${effort}`)}
                selected={filters.effort.includes(effort)}
                onSelectedChange={() => setFilters({ effort: toggle(filters.effort, effort) })}
              />
            ))}
          </Group>

          <div className="flex flex-col gap-2">
            <Select
              label={t('sac.label')}
              value={filters.sacMax ?? NO_LIMIT}
              onValueChange={(value) =>
                setFilters({
                  sacMax: value === NO_LIMIT ? null : (value as SacScale),
                  ...(value === NO_LIMIT ? { includeUnknown: true } : {}),
                })
              }
              options={[
                { value: NO_LIMIT, label: t('sac.any') },
                ...SAC_SCALES.map((value) => ({
                  value,
                  label: t('sac.option', { scale: value, name: t(`sac.levels.${value}`) }),
                })),
              ]}
              hint={t('sac.info')}
            />
            <Switch
              label={t('sac.includeUnknown')}
              checked={filters.includeUnknown}
              disabled={filters.sacMax === null}
              onCheckedChange={(checked) => setFilters({ includeUnknown: checked })}
            />
          </div>
        </Section>

        <Section icon="marking" title={t('sections.marking')}>
          <Group legend={t('marking.shapeLabel')}>
            {MARKING_SHAPES.map((shape) => (
              <MarkingChip
                key={shape}
                marking={{ shape, color: 'other' }}
                label={t(`marking.shape.${shape}`)}
                selected={filters.markingShape.includes(shape)}
                onSelectedChange={() =>
                  setFilters({ markingShape: toggle(filters.markingShape, shape) })
                }
              />
            ))}
          </Group>

          <Group legend={t('marking.colorLabel')}>
            {MARKING_COLORS.map((color) => (
              <MarkingChip
                key={color}
                marking={{ shape: 'dot', color }}
                label={t(`marking.color.${color}`)}
                selected={filters.markingColor.includes(color)}
                onSelectedChange={() =>
                  setFilters({ markingColor: toggle(filters.markingColor, color) })
                }
              />
            ))}
          </Group>
        </Section>

        <Section icon="area" title={t('sections.area')}>
          <AreaPicker
            areaId={filters.areaId}
            areaName={areaName}
            onChange={(area) => {
              setAreaName(area?.name ?? null);
              setFilters({ areaId: area?.id ?? null });
            }}
          />
        </Section>

        <Section icon="other" title={t('sections.other')}>
          <SegmentedControl
            label={t('loop.label')}
            value={filters.loop === null ? NO_LIMIT : String(filters.loop)}
            onValueChange={(value) =>
              setFilters({ loop: value === NO_LIMIT ? null : value === 'true' })
            }
            options={[
              { value: NO_LIMIT, label: t('loop.any') },
              { value: 'true', label: t('loop.yes') },
              { value: 'false', label: t('loop.no') },
            ]}
          />
          <Switch
            label={t('hut')}
            checked={filters.hasHut}
            onCheckedChange={(checked) => setFilters({ hasHut: checked })}
          />
          <Switch
            label={t('water')}
            checked={filters.hasWater}
            onCheckedChange={(checked) => setFilters({ hasWater: checked })}
          />
          <FamilyDogFilters />
        </Section>

        <Section icon="sort" title={t('sections.sort')}>
          <Select
            label={t('sort.label')}
            value={filters.sort}
            onValueChange={(value) => setFilters({ sort: value as Sort })}
            options={sorts.map((value) => ({ value, label: t(`sort.${value}`) }))}
          />
        </Section>

        <div className="sticky bottom-0 flex gap-2 border-t border-border bg-surface py-3">
          <Button variant="secondary" type="button" onClick={reset}>
            {t('reset')}
          </Button>
          <Button type="button" className="flex-1" onClick={() => onOpenChange(false)}>
            {t('show')}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
