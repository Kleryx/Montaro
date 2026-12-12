'use client';

import { Button, Select } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { type CSSProperties, useId, useState } from 'react';

import '../search/search.css';

import { ACTIVITIES, SAC_SCALES } from '../explore-filters/filters';
import type { AiFilters } from './api';
import {
  type ChipField,
  type ChipValue,
  chipsOf,
  type FilterChip,
  removeFilter,
  setFilter,
} from './filters';

const SORTS = ['relevance', 'length_asc', 'length_desc', 'ascent_asc', 'ascent_desc'] as const;

type EditKind =
  { kind: 'number'; factor: number; step: number } | { kind: 'select'; options: readonly string[] };

const EDITORS: Partial<Record<ChipField, EditKind>> = {
  length_min: { kind: 'number', factor: 1000, step: 0.5 },
  length_max: { kind: 'number', factor: 1000, step: 0.5 },
  ascent_min: { kind: 'number', factor: 1, step: 50 },
  ascent_max: { kind: 'number', factor: 1, step: 50 },
  duration_max: { kind: 'number', factor: 3600, step: 0.5 },
  activity: { kind: 'select', options: ACTIVITIES },
  sac_max: { kind: 'select', options: SAC_SCALES },
  sort: { kind: 'select', options: SORTS },
};

const FIELD_CLASS =
  'min-h-11 rounded-md border border-border-strong bg-surface px-3 text-base text-text';

export interface FilterChipsProps {
  filters: AiFilters;
  onChange: (filters: AiFilters) => void;
}

/** The filters the AI understood, as chips the person can edit or remove. */
export function FilterChips({ filters, onChange }: FilterChipsProps) {
  const t = useTranslations('ai-search');
  const format = useFormatter();
  const [editing, setEditing] = useState<ChipField | null>(null);
  const chips = chipsOf(filters);

  const number = (value: number, factor: number) =>
    format.number(value / factor, { maximumFractionDigits: 1 });

  function label({ field, value }: FilterChip): string {
    switch (field) {
      case 'activity':
        return t('chip.activity', {
          value: t(`values.activity.${String(value)}` as 'values.activity.hiking'),
        });
      case 'effort':
        return t('chip.effort', {
          value: (value as number[])
            .map((n) => t(`values.effort.${n}` as 'values.effort.1'))
            .join(', '),
        });
      case 'marking_shape':
        return t('chip.marking_shape', {
          value: (value as string[])
            .map((s) => t(`values.shape.${s}` as 'values.shape.dot'))
            .join(', '),
        });
      case 'marking_color':
        return t('chip.marking_color', {
          value: (value as string[])
            .map((c) => t(`values.color.${c}` as 'values.color.red'))
            .join(', '),
        });
      case 'sort':
        return t('chip.sort', {
          value: t(`values.sort.${String(value)}` as 'values.sort.relevance'),
        });
      case 'loop':
        return value === true ? t('chip.loop') : t('chip.notLoop');
      case 'has_hut':
        return t('chip.has_hut');
      case 'has_water':
        return t('chip.has_water');
      case 'sac_max':
      case 'area_name':
        return t(`chip.${field}`, { value: String(value) });
      default: {
        const factor =
          EDITORS[field]?.kind === 'number' ? (EDITORS[field] as { factor: number }).factor : 1;
        return t(`chip.${field}`, { value: number(Number(value), factor) });
      }
    }
  }

  function apply(field: ChipField, value: ChipValue) {
    onChange(setFilter(filters, field, value));
    setEditing(null);
  }

  if (chips.length === 0) return <p className="text-text-muted">{t('noFilters')}</p>;

  return (
    <ul
      aria-label={t('understoodTitle')}
      className="mt-stagger m-0 flex list-none flex-wrap gap-2 p-0"
    >
      {chips.map((chip, index) => {
        const text = label(chip);
        const editor = EDITORS[chip.field];
        return (
          <li
            key={chip.field}
            style={{ '--mt-i-delay': `${Math.min(index, 8) * 110}ms` } as CSSProperties}
            className="flex flex-wrap items-center gap-1 rounded-full border border-border-strong bg-surface py-1 pl-4 pr-1 text-text"
          >
            {editing === chip.field && editor ? (
              <ChipEditor
                chip={chip}
                editor={editor}
                label={text}
                onApply={(value) => apply(chip.field, value)}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <>
                <span>{text}</span>
                {editor ? (
                  <Button
                    variant="ghost"
                    className="px-3"
                    aria-label={t('edit', { label: text })}
                    onClick={() => setEditing(chip.field)}
                  >
                    {t('editShort')}
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  className="px-3"
                  aria-label={t('remove', { label: text })}
                  onClick={() => onChange(removeFilter(filters, chip.field))}
                >
                  <span aria-hidden="true">×</span>
                </Button>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ChipEditor({
  chip,
  editor,
  label,
  onApply,
  onCancel,
}: {
  chip: FilterChip;
  editor: EditKind;
  label: string;
  onApply: (value: ChipValue) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('ai-search');
  const id = useId();
  const [draft, setDraft] = useState(() =>
    editor.kind === 'number' ? String(Number(chip.value) / editor.factor) : String(chip.value),
  );
  const number = Number(draft);
  const valid =
    editor.kind === 'select' || (draft.trim() !== '' && Number.isFinite(number) && number > 0);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid) return;
    onApply(editor.kind === 'number' ? Math.round(number * editor.factor) : draft);
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2 py-1 pr-1">
      {editor.kind === 'number' ? (
        <>
          <label htmlFor={id} className="sr-only">
            {label}
          </label>
          <input
            id={id}
            type="number"
            inputMode="decimal"
            min={0}
            step={editor.step}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className={`${FIELD_CLASS} w-28`}
          />
        </>
      ) : (
        <Select
          id={id}
          label={label}
          hideLabel
          value={draft}
          onValueChange={setDraft}
          options={editor.options.map((option) => ({
            value: option,
            label:
              chip.field === 'activity'
                ? t(`values.activity.${option}` as 'values.activity.hiking')
                : chip.field === 'sort'
                  ? t(`values.sort.${option}` as 'values.sort.relevance')
                  : option,
          }))}
        />
      )}
      <Button type="submit" disabled={!valid}>
        {t('apply')}
      </Button>
      <Button variant="ghost" onClick={onCancel}>
        {t('cancel')}
      </Button>
    </form>
  );
}
