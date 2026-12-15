'use client';

import { useTranslations } from 'next-intl';

import { CATALOG, GearItemIcon, PICKER_CATEGORIES } from '../gear/catalog';

/** A grid of equipment cards with an icon each; a card is ticked by pressing it. */
export function GearGrid({
  selected,
  onToggle,
}: {
  selected: ReadonlySet<string>;
  onToggle: (key: string) => void;
}) {
  const t = useTranslations('gear');
  return (
    <div className="flex flex-col gap-4">
      {PICKER_CATEGORIES.map((category) => {
        const headingId = `trip-gear-${category}`;
        return (
          <section key={category} aria-labelledby={headingId} className="flex flex-col gap-2">
            <h4 id={headingId} className="text-sm font-semibold">
              {t(`catalog.categories.${category}`)}
            </h4>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CATALOG[category].map((key) => {
                const on = selected.has(key);
                return (
                  <li key={key}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => onToggle(key)}
                      className={`relative flex min-h-24 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 p-2 text-center text-sm font-medium ${
                        on ? 'border-brand bg-surface-muted' : 'border-border bg-surface'
                      }`}
                    >
                      <GearItemIcon itemKey={key} size={36} />
                      <span>{t(`catalog.items.${key}`)}</span>
                      {on ? (
                        <span
                          aria-hidden="true"
                          className="absolute right-2 top-1 text-base font-bold"
                        >
                          ✓
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
