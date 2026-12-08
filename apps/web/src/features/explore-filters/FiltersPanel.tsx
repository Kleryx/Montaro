'use client';

import { MarkingBadge, SegmentedControl, Select, Sheet, type SheetSnap, Switch } from '@montaro/ui';
import { Button, FilterChip } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { AreaPicker } from './AreaPicker';
import { FamilyDogFilters } from './FamilyDogFilters';
import {
  ACTIVITIES,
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
import { useTrailFilters } from './useTrailFilters';

const NO_LIMIT = 'any';

function toggle<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((v) => v !== item) : [...list, item];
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

/** The filters of the Explore page. Every change goes to the URL; the page makes the requests. */
export function FiltersPanel({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('explore-filters');
  const format = useFormatter();
  const { filters, setFilters, reset, canSortByDistance } = useTrailFilters();
  const [snap, setSnap] = useState<SheetSnap>(90);
  const [areaName, setAreaName] = useState<string | null>(null);

  const km = (m: number) => `${format.number(m / 1000)} km`;
  const meters = (m: number) => `${format.number(m)} m`;
  const hours = (s: number) => t('duration.hours', { value: format.number(s / 3600) });

  const lengthValue = [(filters.lengthMin ?? 0) / 1000, (filters.lengthMax ?? LENGTH_MAX_M) / 1000];
  const sorts = SORTS.filter((s) => s !== 'distance' || canSortByDistance);

  return (
    <Sheet
      title={t('title')}
      open={open}
      onOpenChange={onOpenChange}
      snap={snap}
      onSnapChange={setSnap}
      expandLabel={t('expand')}
      collapseLabel={t('collapse')}
      closeLabel={t('close')}
      modal
    >
      <div className="flex flex-col gap-6 pt-2">
        <Select
          label={t('activity.label')}
          value={filters.activity}
          onValueChange={(value) => setFilters({ activity: value as (typeof ACTIVITIES)[number] })}
          options={ACTIVITIES.map((value) => ({ value, label: t(`activity.${value}`) }))}
        />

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

        <Group legend={t('effort.label')}>
          {EFFORTS.map((effort) => (
            <FilterChip
              key={effort}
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
              ...SAC_SCALES.map((value) => ({ value, label: value })),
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

        <AreaPicker
          areaId={filters.areaId}
          areaName={areaName}
          onChange={(area) => {
            setAreaName(area?.name ?? null);
            setFilters({ areaId: area?.id ?? null });
          }}
        />

        <Select
          label={t('sort.label')}
          value={filters.sort}
          onValueChange={(value) => setFilters({ sort: value as Sort })}
          options={sorts.map((value) => ({ value, label: t(`sort.${value}`) }))}
        />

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
