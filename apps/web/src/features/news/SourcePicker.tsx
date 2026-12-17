'use client';

import { ChevronDownIcon, ListIcon, SearchIcon } from '@montaro/ui';
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

export interface SourceOption {
  value: string;
  label: string;
  count?: number;
  icon: ReactNode;
}

interface SourcePickerProps {
  label: string;
  allLabel: string;
  searchLabel: string;
  noMatch: string;
  options: SourceOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  className?: string;
}

/** Letters without diacritics, lower case: „Brașov” matches „brasov”. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * The source filter: a button that opens a list of sites with a search field on top.
 * Arrows move through the list, Enter chooses, Escape closes.
 */
export function SourcePicker({
  label,
  allLabel,
  searchLabel,
  noMatch,
  options,
  value,
  onChange,
  className,
}: SourcePickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();

  const all: SourceOption = { value: '', label: allLabel, icon: <ListIcon size={18} /> };
  const shown = useMemo(() => {
    const words = fold(search).split(/\s+/).filter(Boolean);
    const matching = words.length
      ? options.filter((o) => {
          const text = fold(`${o.label} ${o.value}`);
          return words.every((word) => text.includes(word));
        })
      : options;
    return words.length ? matching : [all, ...matching];
    // `all` changes only with its label
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, search, allLabel]);
  const chosen = options.find((o) => o.value === value);

  // Closes on a click outside.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  // On open: empty search, the chosen site highlighted, focus in the search field.
  useEffect(() => {
    if (!open) return;
    setSearch('');
    const index = value ? options.findIndex((o) => o.value === value) + 1 : 0;
    setActive(Math.max(0, index));
    input.current?.focus();
    // only when it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const choose = (option: SourceOption) => {
    onChange(option.value || null);
    setOpen(false);
  };

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((i) => Math.min(shown.length - 1, i + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = shown[active];
      if (option) choose(option);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div ref={root} className={`relative ${className ?? ''}`}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`mt-ease inline-flex h-11 w-full items-center justify-between gap-2 rounded-control border-[1.5px] bg-surface px-3.5 text-sm text-text shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-border-strong focus:outline-none focus-visible:border-brand ${
          open ? 'border-brand' : 'border-border'
        }`}
      >
        <span className="inline-flex min-w-0 items-center gap-2">
          {chosen ? chosen.icon : all.icon}
          <span className="truncate">
            {chosen
              ? `${chosen.label}${chosen.count != null ? ` (${chosen.count})` : ''}`
              : allLabel}
          </span>
        </span>
        <span
          aria-hidden="true"
          className={`flex shrink-0 text-text-muted transition-transform ${open ? 'rotate-180' : ''}`}
        >
          <ChevronDownIcon size={16} />
        </span>
      </button>

      {open ? (
        <div className="mt-pop absolute left-0 top-full z-50 mt-1.5 w-full min-w-72 overflow-hidden rounded-xl border border-border/60 bg-surface text-text shadow-[0_16px_40px_-12px_rgba(22,31,19,0.28),0_2px_6px_rgba(22,31,19,0.06)]">
          <div className="flex items-center gap-2 border-b border-border/60 px-3">
            <span aria-hidden="true" className="flex shrink-0 text-text-muted">
              <SearchIcon />
            </span>
            <input
              ref={input}
              type="search"
              role="combobox"
              aria-label={searchLabel}
              aria-controls={listId}
              aria-expanded="true"
              aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
              placeholder={searchLabel}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKey}
              className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-text-muted sm:text-sm [&::-webkit-search-cancel-button]:hidden"
            />
          </div>
          <ul
            ref={list}
            id={listId}
            role="listbox"
            aria-label={label}
            className="max-h-80 overflow-y-auto p-1.5"
          >
            {shown.length === 0 ? (
              <li className="px-2.5 py-3 text-sm text-text-muted">{noMatch}</li>
            ) : (
              shown.map((option, index) => {
                const selected = (option.value || null) === value;
                return (
                  <li
                    key={option.value || '*'}
                    id={`${listId}-${index}`}
                    data-index={index}
                    role="option"
                    aria-selected={selected}
                    onPointerMove={() => setActive(index)}
                    onClick={() => choose(option)}
                    className={`mt-ease flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-base select-none sm:text-sm ${
                      index === active ? 'bg-surface-muted' : ''
                    } ${selected ? 'font-semibold' : ''}`}
                  >
                    {option.icon}
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    {option.count != null ? (
                      <span className="shrink-0 tabular-nums text-text-muted">{option.count}</span>
                    ) : null}
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
