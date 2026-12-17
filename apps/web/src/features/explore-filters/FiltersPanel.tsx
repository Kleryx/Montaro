'use client';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  MarkingBadge,
  SegmentedControl,
  Select,
  Switch,
  Tooltip,
  TooltipProvider,
} from '@montaro/ui';
import { Button, FilterChip } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { ActivitySelector } from './ActivitySelector';
import { AreaPicker } from './AreaPicker';
import { FamilyDogFilters, InfoTip, OptionIcon, OptionSwitch } from './FamilyDogFilters';
import {
  ASCENT_STOPS_M,
  DEFAULT_SORT,
  DURATION_STOPS_S,
  EFFORTS,
  LENGTH_STOPS_M,
  MARKING_SHAPES,
  SAC_SCALES,
  type SacScale,
  SORTS,
  type Sort,
} from './filters';
import { EFFORT_CHIP_OFF, EFFORT_CHIP_ON, EFFORT_ICON_COLORS } from './QuickEffortFilters';
import { RangeField } from './RangeField';
import { SectionIcon, type SectionIconName } from './SectionIcons';
import { useTrailFilters } from './useTrailFilters';

const NO_LIMIT = 'any';

function toggle<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((v) => v !== item) : [...list, item];
}

/**
 * One filter with its icon in front (#1270): no group titles, each filter has its own label (in the
 * control) and its own icon.
 */
function Filter({ icon, children }: { icon: SectionIconName; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 border-b border-border pb-3">
      <span className="mt-px inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-muted text-brand">
        <SectionIcon name={icon} size={18} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">{children}</div>
    </div>
  );
}

function Group({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-1 border-0 p-0">
      <legend className="mb-1 text-sm font-medium text-text">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">{children}</div>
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

function SortIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4m-3.5 3.5L17 4l3.5 3.5" />
    </svg>
  );
}

/**
 * The sort of the list (#1174, #1269): a square button with an icon, on the same row as the search
 * and the filters, that opens the list of sorts. The chosen sort is ticked in the list; any sort
 * other than the default puts a dot on the button (and its name in the button's label).
 * `distance` only shows when the URL has a position. `bordered`: an outlined button, for a page
 * where the buttons next to it are outlined too.
 */
export function SortSelect({
  bordered = false,
  distance,
}: {
  bordered?: boolean;
  /**
   * Lets the list offer "distance from me" even before the position is known: picking it asks
   * for the position (`locate`); leaving it drops the position from the URL (`clear`).
   */
  distance?: { locate: () => void; clear: () => void; locating: boolean; locatingLabel: string };
} = {}) {
  const t = useTranslations('explore-filters');
  const { filters, setFilters, canSortByDistance } = useTrailFilters();
  const sorts = SORTS.filter((s) => s !== 'distance' || canSortByDistance || distance);
  const changed = filters.sort !== DEFAULT_SORT;
  const label = changed ? `${t('sort.label')}: ${t(`sort.${filters.sort}`)}` : t('sort.label');
  return (
    <TooltipProvider>
      <DropdownMenu>
        <Tooltip content={t('sort.label')}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={label}
              className={`mt-press relative inline-flex size-11 shrink-0 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus data-[state=open]:bg-surface-muted ${
                bordered
                  ? 'border-[1.5px] border-brand text-brand hover:bg-surface-muted'
                  : 'text-text hover:bg-surface-muted'
              }`}
            >
              <SortIcon />
              {changed ? (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-brand ring-2 ring-surface"
                />
              ) : null}
            </button>
          </DropdownMenuTrigger>
        </Tooltip>
        <DropdownMenuContent>
          <DropdownMenuLabel>{t('sort.label')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={filters.sort}
            onValueChange={(value) => {
              if (distance && value === 'distance' && !canSortByDistance) {
                distance.locate();
                return;
              }
              if (distance && value !== 'distance' && canSortByDistance) {
                distance.clear();
                if (value === DEFAULT_SORT) return;
              }
              setFilters({ sort: value as Sort });
            }}
          >
            {sorts.map((value) => (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                disabled={value === 'distance' && distance?.locating}
              >
                {value === 'distance' && distance?.locating
                  ? distance.locatingLabel
                  : t(`sort.${value}`)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </TooltipProvider>
  );
}

/**
 * The filters of the Explore page. Every change goes to the URL; the page makes the requests.
 *
 * It lives in the same card as the list of trails and shows in the place of the list (#1174), under
 * the search field. It has no outside click of its own: a click on the page does not close it, and
 * a click outside a dropdown only closes the dropdown. The page closes it with the filters button,
 * "Show trails" and Escape.
 */
export function FiltersPanel({
  onClose,
  columns = 1,
}: {
  onClose: () => void;
  /** 2: the filters sit on two columns from the `md` width up (the wide dropdown of `/trails`). */
  columns?: 1 | 2;
}) {
  const t = useTranslations('explore-filters');
  const format = useFormatter();
  const { filters, setFilters, reset, activeCount } = useTrailFilters();
  const [areaName, setAreaName] = useState<string | null>(null);

  const km = (m: number, openEnd: boolean) =>
    `${format.number(m / 1000)}${openEnd ? '+' : ''} km`;
  const meters = (m: number, openEnd: boolean) => `${format.number(m)}${openEnd ? '+' : ''} m`;
  const hours = (s: number, openEnd: boolean) =>
    t('duration.hours', { value: `${format.number(s / 3600)}${openEnd ? '+' : ''}` });

  const lastLength = LENGTH_STOPS_M[LENGTH_STOPS_M.length - 1] ?? 0;
  const lastAscent = ASCENT_STOPS_M[ASCENT_STOPS_M.length - 1] ?? 0;
  const lastDuration = DURATION_STOPS_S[DURATION_STOPS_S.length - 1] ?? 0;

  return (
    <TooltipProvider>
      <div
        className={
          columns === 2
            ? 'grid grid-cols-1 gap-3 pt-1 md:grid-cols-2 md:gap-x-5'
            : 'flex flex-col gap-3 pt-1'
        }
      >
        <p
          role="status"
          className={`text-sm font-medium text-text-muted ${columns === 2 ? 'md:col-span-2' : ''}`}
        >
          {activeCount === 0 ? t('noneActive') : t('activeCount', { count: activeCount })}
        </p>

        <Filter icon="activity">
          <p className="text-sm font-medium text-text">{t('activity.label')}</p>
          <ActivitySelector
            value={filters.activity}
            onChange={(activity) => setFilters({ activity })}
          />
        </Filter>

        <Filter icon="length">
          <RangeField
            label={t('length.label')}
            stops={LENGTH_STOPS_M}
            value={[filters.lengthMin ?? 0, filters.lengthMax ?? lastLength]}
            formatValue={km}
            onCommit={([low = 0, high = lastLength]) =>
              setFilters({
                lengthMin: low > 0 ? low : null,
                lengthMax: high < lastLength ? high : null,
              })
            }
          />
        </Filter>

        <Filter icon="duration">
          <RangeField
            label={t('duration.label')}
            stops={DURATION_STOPS_S}
            value={[filters.durationMax ?? lastDuration]}
            formatValue={hours}
            onCommit={([value = lastDuration]) =>
              setFilters({ durationMax: value < lastDuration ? Math.round(value) : null })
            }
          />
        </Filter>

        <Filter icon="ascent">
          <RangeField
            label={t('ascent.label')}
            stops={ASCENT_STOPS_M}
            value={[filters.ascentMax ?? lastAscent]}
            formatValue={meters}
            onCommit={([value = lastAscent]) =>
              setFilters({ ascentMax: value < lastAscent ? value : null })
            }
          />
        </Filter>

        <Filter icon="effort">
          <Group legend={t('effort.label')}>
            {EFFORTS.map((effort) => {
              const selected = filters.effort.includes(effort);
              return (
                <FilterChip
                  key={effort}
                  level={effort}
                  levelClassName={EFFORT_ICON_COLORS[effort]}
                  label={t(`effort.${effort}`)}
                  selected={selected}
                  onSelectedChange={() => setFilters({ effort: toggle(filters.effort, effort) })}
                  className={`px-3 ${selected ? EFFORT_CHIP_ON : EFFORT_CHIP_OFF}`}
                />
              );
            })}
          </Group>
        </Filter>

        <Filter icon="technical">
          <div className="flex items-end gap-1">
            <Select
              className="min-w-0 flex-1"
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
            />
            <InfoTip label={t('sac.infoLabel')} content={t('sac.info')} />
          </div>
          <Switch
            label={t('sac.includeUnknown')}
            checked={filters.includeUnknown}
            disabled={filters.sacMax === null}
            onCheckedChange={(checked) => setFilters({ includeUnknown: checked })}
          />
        </Filter>

        <Filter icon="marking">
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
        </Filter>

        <Filter icon="area">
          <AreaPicker
            areaId={filters.areaId}
            areaName={areaName}
            onChange={(area) => {
              setAreaName(area?.name ?? null);
              setFilters({ areaId: area?.id ?? null });
            }}
          />
        </Filter>

        {/* These already carry their own icon in front (`OptionIcon`), so they need no `Filter`. */}
        <div className="flex flex-col gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <OptionIcon name="loop" />
            <SegmentedControl
              fullWidth
              className="min-w-0 flex-1"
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
          </div>
          <OptionSwitch
            icon="hut"
            label={t('hut')}
            checked={filters.hasHut}
            onCheckedChange={(checked) => setFilters({ hasHut: checked })}
          />
          <OptionSwitch
            icon="water"
            label={t('water')}
            checked={filters.hasWater}
            onCheckedChange={(checked) => setFilters({ hasWater: checked })}
          />
          <FamilyDogFilters />
        </div>

        <div
          className={`sticky bottom-0 flex gap-2 border-t border-border bg-surface py-2 ${columns === 2 ? 'md:col-span-2' : ''}`}
        >
          <Button variant="secondary" type="button" onClick={reset} disabled={activeCount === 0}>
            {t('reset')}
          </Button>
          <Button type="button" className="flex-1" onClick={onClose}>
            {t('show')}
          </Button>
        </div>
      </div>
    </TooltipProvider>
  );
}
