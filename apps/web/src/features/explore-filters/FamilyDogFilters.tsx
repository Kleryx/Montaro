'use client';

import { Switch } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { useTrailFilters } from './useTrailFilters';

/** The criteria of `family=true`; they mirror the API and are listed so nothing is hidden. */
const FAMILY_CRITERIA = ['length', 'ascent', 'sac', 'effort', 'unknown'] as const;
const DOG_CRITERIA = ['source', 'forbidden', 'unknown'] as const;
const WHEELCHAIR_CRITERIA = [
  'yes',
  'surface',
  'smoothness',
  'steps',
  'incline',
  'unknown',
] as const;

function InfoToggle({
  label,
  heading,
  items,
}: {
  label: string;
  heading: string;
  items: string[];
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={label}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-11 min-w-11 items-center justify-center self-start rounded-full border border-border-strong bg-surface text-sm font-semibold text-text hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <span aria-hidden="true">{open ? '×' : 'i'}</span>
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="rounded-md bg-surface-muted p-3 text-sm text-text"
      >
        <p className="font-medium">{heading}</p>
        <ul className="ml-5 list-disc">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The toggles "for families", "with the dog" and "wheelchair accessible". Each writes its parameter to the URL. */
export function FamilyDogFilters() {
  const t = useTranslations('explore-filters');
  const { filters, setFilters } = useTrailFilters();
  const disclaimer = t('disclaimer');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <Switch
              label={t('family.label')}
              checked={filters.family}
              onCheckedChange={(checked) => setFilters({ family: checked })}
            />
          </div>
          <InfoToggle
            label={t('family.infoLabel')}
            heading={t('family.infoTitle')}
            items={[...FAMILY_CRITERIA.map((key) => t(`family.criteria.${key}`)), disclaimer]}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <Switch
              label={t('dog.label')}
              checked={filters.dogAllowed}
              onCheckedChange={(checked) => setFilters({ dogAllowed: checked })}
            />
          </div>
          <InfoToggle
            label={t('dog.infoLabel')}
            heading={t('dog.infoTitle')}
            items={[...DOG_CRITERIA.map((key) => t(`dog.criteria.${key}`)), disclaimer]}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <Switch
              label={t('wheelchair.label')}
              checked={filters.wheelchair}
              onCheckedChange={(checked) => setFilters({ wheelchair: checked })}
            />
          </div>
          <InfoToggle
            label={t('wheelchair.infoLabel')}
            heading={t('wheelchair.infoTitle')}
            items={[
              ...WHEELCHAIR_CRITERIA.map((key) => t(`wheelchair.criteria.${key}`)),
              t('wheelchair.disclaimer'),
            ]}
          />
        </div>
      </div>
    </div>
  );
}
