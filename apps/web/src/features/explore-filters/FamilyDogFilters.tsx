'use client';

import { Switch, Tooltip } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';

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

export type OptionIconName = 'loop' | 'hut' | 'water' | 'family' | 'dog' | 'wheelchair';

const OPTION_PATHS: Record<OptionIconName, ReactNode> = {
  // a circular arrow: a loop trail
  loop: (
    <>
      <path d="M20 12a8 8 0 1 1-2.5-5.8" />
      <path d="M20 4v4.5h-4.5" />
    </>
  ),
  // a hut: roof and walls with a door
  hut: (
    <>
      <path d="M3 11.5 12 4l9 7.5" />
      <path d="M5.5 10v10h13V10" />
      <path d="M10 20v-5h4v5" />
    </>
  ),
  // a drop
  water: <path d="M12 3.5s6 6.2 6 10.5a6 6 0 0 1-12 0c0-4.3 6-10.5 6-10.5Z" />,
  // an adult and a child
  family: (
    <>
      <circle cx="8" cy="5.5" r="2" />
      <path d="M8 8.5v6.5M5 20l3-5 3 5M5 11.5h6" />
      <circle cx="17" cy="11" r="1.6" />
      <path d="M17 13.2v4.3M14.8 21l2.2-3.5 2.2 3.5" />
    </>
  ),
  // a paw: pad and four toes
  dog: (
    <>
      <path d="M12 12.5c-2.6 0-4.6 2.3-4.6 4.2 0 1.6 1.4 2.3 2.7 2.3 1 0 1.3-.4 1.9-.4s.9.4 1.9.4c1.3 0 2.7-.7 2.7-2.3 0-1.9-2-4.2-4.6-4.2Z" />
      <circle cx="6" cy="10.5" r="1.4" />
      <circle cx="9.5" cy="6.8" r="1.4" />
      <circle cx="14.5" cy="6.8" r="1.4" />
      <circle cx="18" cy="10.5" r="1.4" />
    </>
  ),
  // a wheelchair
  wheelchair: (
    <>
      <circle cx="10" cy="4.5" r="1.6" />
      <path d="M10 7.5V14h5l2.5 5M10 10.5h4.5" />
      <path d="M7.5 11.5A5.5 5.5 0 1 0 14 19" />
    </>
  ),
};

/** A small decorative icon before an option of "Other" (#1174); the label carries the meaning. */
export function OptionIcon({ name }: { name: OptionIconName }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 text-brand"
    >
      {OPTION_PATHS[name]}
    </svg>
  );
}

/** A floating tooltip with the criteria of a filter; the button opens it by hover, focus or tap. */
export function InfoTip({ label, content }: { label: string; content: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip content={content} open={open} onOpenChange={setOpen}>
      <button
        type="button"
        aria-label={label}
        onClick={() => setOpen(true)}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <span
          aria-hidden="true"
          className="inline-flex size-5 items-center justify-center rounded-full border border-current text-xs"
        >
          i
        </span>
      </button>
    </Tooltip>
  );
}

/** A switch with an icon in front and, optionally, a tooltip with the criteria behind. */
export function OptionSwitch({
  icon,
  label,
  checked,
  onCheckedChange,
  info,
}: {
  icon: OptionIconName;
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  info?: { label: string; heading: string; items: string[] };
}) {
  return (
    <div className="flex items-center gap-2">
      <OptionIcon name={icon} />
      <Switch
        className="min-w-0 flex-1"
        label={label}
        checked={checked}
        onCheckedChange={onCheckedChange}
      />
      {info ? (
        <InfoTip label={info.label} content={`${info.heading} ${info.items.join(' · ')}`} />
      ) : null}
    </div>
  );
}

/** The toggles "for families", "with the dog" and "wheelchair accessible". Each writes its parameter to the URL. */
export function FamilyDogFilters() {
  const t = useTranslations('explore-filters');
  const { filters, setFilters } = useTrailFilters();
  const disclaimer = t('disclaimer');

  return (
    <div className="flex flex-col">
      <OptionSwitch
        icon="family"
        label={t('family.label')}
        checked={filters.family}
        onCheckedChange={(checked) => setFilters({ family: checked })}
        info={{
          label: t('family.infoLabel'),
          heading: t('family.infoTitle'),
          items: [...FAMILY_CRITERIA.map((key) => t(`family.criteria.${key}`)), disclaimer],
        }}
      />
      <OptionSwitch
        icon="dog"
        label={t('dog.label')}
        checked={filters.dogAllowed}
        onCheckedChange={(checked) => setFilters({ dogAllowed: checked })}
        info={{
          label: t('dog.infoLabel'),
          heading: t('dog.infoTitle'),
          items: [...DOG_CRITERIA.map((key) => t(`dog.criteria.${key}`)), disclaimer],
        }}
      />
      <OptionSwitch
        icon="wheelchair"
        label={t('wheelchair.label')}
        checked={filters.wheelchair}
        onCheckedChange={(checked) => setFilters({ wheelchair: checked })}
        info={{
          label: t('wheelchair.infoLabel'),
          heading: t('wheelchair.infoTitle'),
          items: [
            ...WHEELCHAIR_CRITERIA.map((key) => t(`wheelchair.criteria.${key}`)),
            t('wheelchair.disclaimer'),
          ],
        }}
      />
    </div>
  );
}
