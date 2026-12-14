'use client';

import { Button, Callout } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { ApiError } from '@/lib/api';

import { type ChecklistFilter, CHECKLIST_FILTERS, checklistItems } from './checklistData';
import { createList, fetchLists, listsKey, saveListItems } from './client';

const STORAGE_KEY = 'montaro.gear.checklist.v1';
/** Name of the account list that holds the checked item keys (one item per checked key). */
const ACCOUNT_LIST_NAME = 'Checklist echipament';

interface Stored {
  filters: ChecklistFilter[];
  checked: string[];
}

function load(): Stored {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { filters: [], checked: [] };
    const data = JSON.parse(raw) as Partial<Stored>;
    return {
      filters: (data.filters ?? []).filter((f): f is ChecklistFilter =>
        (CHECKLIST_FILTERS as readonly string[]).includes(f),
      ),
      checked: (data.checked ?? []).filter((k): k is string => typeof k === 'string'),
    };
  } catch {
    return { filters: [], checked: [] };
  }
}

export function ChecklistSection() {
  const t = useTranslations('gear');
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<ChecklistFilter[]>([]);
  const [checked, setChecked] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const merged = useRef(false);

  useEffect(() => {
    const stored = load();
    setFilters(stored.filters);
    setChecked(stored.checked);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ filters, checked }));
    } catch {
      // Storage unavailable: the account copy (if any) still works.
    }
  }, [filters, checked, ready]);

  const lists = useQuery({
    queryKey: listsKey,
    queryFn: ({ signal }) => fetchLists(signal),
    retry: false,
  });
  const loggedIn = lists.isSuccess;
  const accountList = lists.data?.items.find((l) => l.name === ACCOUNT_LIST_NAME) ?? null;

  // Once, after login state and local state are known: union of local and account checks.
  useEffect(() => {
    if (!ready || !lists.isSuccess || merged.current) return;
    merged.current = true;
    if (accountList) {
      const remote = accountList.items.filter((i) => i.checked).map((i) => i.name);
      setChecked((local) => Array.from(new Set([...local, ...remote])));
    }
  }, [ready, lists.isSuccess, accountList]);

  const save = useMutation({
    mutationFn: async (keys: string[]) => {
      const items = keys.map((name) => ({ name, checked: true }));
      const payload = items.map((i) => ({ ...i, inventory_item_id: null, weight_g: null }));
      if (accountList) return saveListItems(accountList.id, payload);
      const created = await createList(ACCOUNT_LIST_NAME);
      return saveListItems(created.id, payload);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: listsKey }),
  });

  function toggle(key: string) {
    const next = checked.includes(key) ? checked.filter((k) => k !== key) : [...checked, key];
    setChecked(next);
    if (loggedIn) save.mutate(next);
  }

  function toggleFilter(f: ChecklistFilter) {
    setFilters((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]));
  }

  const items = checklistItems(filters);
  const done = items.filter((k) => checked.includes(k)).length;
  const unauth = lists.error instanceof ApiError && lists.error.status === 401;

  return (
    <section aria-labelledby="gear-checklist-title" className="flex flex-col gap-4">
      <h2 id="gear-checklist-title" className="text-xl font-semibold">
        {t('checklist.title')}
      </h2>
      <p className="text-sm">{t('checklist.intro')}</p>
      <div role="group" aria-label={t('checklist.filters')} className="flex flex-wrap gap-2">
        {CHECKLIST_FILTERS.map((f) => (
          <Button
            key={f}
            type="button"
            variant={filters.includes(f) ? 'primary' : 'secondary'}
            aria-pressed={filters.includes(f)}
            onClick={() => toggleFilter(f)}
          >
            {t(`checklist.filter.${f}`)}
          </Button>
        ))}
        {filters.length > 0 && (
          <Button type="button" variant="secondary" onClick={() => setFilters([])}>
            {t('checklist.clear')}
          </Button>
        )}
      </div>
      {filters.length === 0 && <p className="text-sm">{t('checklist.none')}</p>}
      <p role="status" className="text-sm">
        {t('checklist.count', { checked: done, total: items.length })}
      </p>
      {items.length === 0 ? (
        <p>{t('checklist.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((key) => (
            <li key={key}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={checked.includes(key)}
                  onChange={() => toggle(key)}
                />
                <span className={checked.includes(key) ? 'line-through' : undefined}>
                  {t.has(`items.${key}`) ? t(`items.${key}`) : t('itemFallback')}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {save.isError && <Callout variant="critical" title={t('checklist.saveError')} />}
      {unauth && <p className="text-sm">{t('checklist.loginHint')}</p>}
      <p className="text-sm">{t('checklist.disclaimer')}</p>
    </section>
  );
}
