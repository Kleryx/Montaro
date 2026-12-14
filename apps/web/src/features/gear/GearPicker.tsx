'use client';

import { useTranslations } from 'next-intl';

import { CATALOG, GearItemIcon, PICKER_CATEGORIES } from './catalog';

/**
 * Lists of buttons grouped by category: one click adds an item to the list, a second click
 * takes it out. Nothing has to be typed.
 */
export function GearPicker({
  selectedNames,
  disabled,
  onToggle,
}: {
  selectedNames: ReadonlySet<string>;
  disabled: boolean;
  onToggle: (name: string) => void;
}) {
  const t = useTranslations('gear');
  return (
    <div className="flex flex-col gap-4 print:hidden">
      <div>
        <h4 className="font-semibold">{t('catalog.title')}</h4>
        <p className="text-sm text-text-muted">{t('catalog.hint')}</p>
      </div>
      {PICKER_CATEGORIES.map((category) => {
        const headingId = `gear-picker-${category}`;
        return (
          <section key={category} aria-labelledby={headingId} className="flex flex-col gap-2">
            <h5 id={headingId} className="flex items-center gap-2 text-sm font-semibold">
              <GearItemIcon itemKey={CATALOG[category][0] ?? 'backpack'} size={18} />
              {t(`catalog.categories.${category}`)}
            </h5>
            <ul className="flex flex-wrap gap-2">
              {CATALOG[category].map((key) => {
                const name = t(`catalog.items.${key}`);
                const selected = selectedNames.has(name);
                return (
                  <li key={key}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      disabled={disabled}
                      onClick={() => onToggle(name)}
                      className={`flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-60 ${
                        selected
                          ? 'border-brand bg-surface-muted'
                          : 'border-border bg-surface'
                      }`}
                    >
                      <GearItemIcon itemKey={key} size={22} />
                      <span>{name}</span>
                      {selected ? <span aria-hidden="true">✓</span> : null}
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
