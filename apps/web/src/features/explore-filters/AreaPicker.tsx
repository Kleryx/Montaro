'use client';

import { Button } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';

import { MIN_QUERY } from '@/features/search/api';
import { useSearch } from '@/features/search/useSearch';

const AREA_ONLY = ['area'] as const;

function useDebounced(value: string, delay = 250): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** The area filter: a combobox over the area search (`types=area`). */
export function AreaPicker({
  areaId,
  areaName,
  onChange,
}: {
  areaId: string | null;
  /** Known only when the area was picked here; a link carries just the id. */
  areaName: string | null;
  onChange: (area: { id: string; name: string } | null) => void;
}) {
  const t = useTranslations('explore-filters');
  const base = useId();
  const [text, setText] = useState('');
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const query = useDebounced(text.trim());
  const search = useSearch(query, AREA_ONLY, 8);
  const ready = query.length >= MIN_QUERY && query === text.trim();
  const items = ready ? (search.data?.items ?? []) : [];
  const listId = `${base}-list`;
  const message =
    ready && search.isError
      ? t('area.error')
      : ready && search.isSuccess && items.length === 0
        ? t('area.noResults')
        : '';
  const showPopup = open && ready && (items.length > 0 || message !== '');

  const pick = (index: number) => {
    const item = items[index];
    if (!item) return;
    onChange({ id: item.id, name: item.name });
    setText('');
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`${base}-input`} className="text-sm font-medium text-text">
        {t('area.label')}
      </label>
      <p id={`${base}-hint`} className="text-sm text-text-muted">
        {t('area.hint')}
      </p>
      {areaId ? (
        <div className="flex items-center justify-between gap-2">
          <span>{areaName ?? t('area.selected')}</span>
          <Button variant="ghost" type="button" onClick={() => onChange(null)}>
            {t('area.clear')}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-text-muted">{t('area.none')}</p>
      )}
      {/* The results float over the panel (#1271): opening them moves nothing below. */}
      <div className="relative">
        <input
          id={`${base}-input`}
          type="search"
          role="combobox"
          aria-expanded={open && ready && items.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-describedby={`${base}-hint`}
          aria-activedescendant={active >= 0 ? `${base}-opt-${active}` : undefined}
          autoComplete="off"
          placeholder={t('area.placeholder')}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          // A click outside moves the focus away and closes the list; a click on an option does not
          // (its `mousedown` keeps the focus here).
          onBlur={() => {
            setOpen(false);
            setActive(-1);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setOpen(true);
              if (items.length === 0) return;
              const down = event.key === 'ArrowDown';
              setActive((c) =>
                c < 0
                  ? down
                    ? 0
                    : items.length - 1
                  : (c + (down ? 1 : -1) + items.length) % items.length,
              );
            } else if (event.key === 'Enter' && active >= 0) {
              event.preventDefault();
              pick(active);
            } else if (event.key === 'Escape' && open) {
              event.stopPropagation();
              setOpen(false);
            }
          }}
          className="min-h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        />
        <div
          hidden={!showPopup}
          className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-md border border-border bg-surface shadow-raised"
        >
          <ul
            id={listId}
            role="listbox"
            aria-label={t('area.results')}
            hidden={items.length === 0}
            className="m-0 max-h-72 list-none overflow-y-auto p-1"
          >
            {items.map((item, index) => (
              // Keyboard use goes through the input (aria-activedescendant), as in the combobox pattern.
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events
              <li
                key={item.id}
                id={`${base}-opt-${index}`}
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(index)}
                className={`flex min-h-11 cursor-pointer items-center rounded-sm px-3 py-2 ${index === active ? 'bg-surface-muted' : 'hover:bg-surface-muted'}`}
              >
                {item.name}
              </li>
            ))}
          </ul>
          {message ? (
            <p aria-hidden="true" className="m-0 px-3 py-2 text-sm text-text-muted">
              {message}
            </p>
          ) : null}
        </div>
      </div>
      <p role="status" className="sr-only">
        {message}
      </p>
    </div>
  );
}
