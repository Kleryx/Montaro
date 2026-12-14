'use client';

import { Button, Callout, EmptyState, Input } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useMemo, useState } from 'react';

import { ApiError } from '@/lib/api';

import {
  createList,
  deleteList,
  fetchLists,
  listsKey,
  saveListItems,
  type ListItemInput,
  toInput,
} from './client';
import { CATALOG, GearItemIcon, PICKER_CATEGORIES } from './catalog';
import { GearPicker } from './GearPicker';
import { LoginRequired } from './LoginRequired';
import type { GearList } from './schemas';
import { useWeight } from './weight';

const MAX_NAME = 80;

export function ListsSection() {
  const t = useTranslations('gear');
  const [selected, setSelected] = useState<string | null>(null);
  const query = useQuery({
    queryKey: listsKey,
    queryFn: ({ signal }) => fetchLists(signal),
    retry: false,
  });

  let body;
  if (query.isPending) {
    body = <p role="status">{t('lists.loading')}</p>;
  } else if (query.error instanceof ApiError && query.error.status === 401) {
    return (
      <section aria-labelledby="gear-lists-title" className="flex flex-col gap-4">
        <h2 id="gear-lists-title" className="text-xl font-semibold">
          {t('page.listsTitle')}
        </h2>
        <LoginRequired />
      </section>
    );
  } else if (query.isError) {
    body = (
      <div className="flex flex-col gap-2">
        <Callout variant="critical" title={t('lists.errors.load')} />
        <Button className="self-start" variant="secondary" onClick={() => void query.refetch()}>
          {t('section.retry')}
        </Button>
      </div>
    );
  } else {
    const lists = query.data.items;
    const current = lists.find((list) => list.id === selected) ?? lists[0] ?? null;
    body = (
      <>
        <NewList />
        {lists.length === 0 ? (
          <EmptyState title={t('lists.empty')} headingLevel={3} illustration="/illustrations/gear.svg" />
        ) : null}
        {lists.length > 1 ? (
          <nav aria-label={t('lists.yourLists')} className="flex flex-wrap gap-2 print:hidden">
            {lists.map((list) => (
              <Button
                key={list.id}
                variant={list.id === current?.id ? 'primary' : 'secondary'}
                aria-pressed={list.id === current?.id}
                aria-label={t('lists.open', { name: list.name })}
                onClick={() => setSelected(list.id)}
              >
                {list.name}
              </Button>
            ))}
          </nav>
        ) : null}
        {current ? <ListCard key={current.id} list={current} /> : null}
      </>
    );
  }

  return (
    <section aria-labelledby="gear-lists-title" className="flex flex-col gap-4">
      <h2 id="gear-lists-title" className="text-xl font-semibold print:hidden">
        {t('page.listsTitle')}
      </h2>
      {body}
    </section>
  );
}

function NewList() {
  const t = useTranslations('gear');
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [invalid, setInvalid] = useState(false);
  const create = useMutation({
    mutationFn: (value: string) => createList(value),
    onSuccess: async () => {
      setName('');
      await queryClient.invalidateQueries({ queryKey: listsKey });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = name.trim();
    const bad = value.length === 0 || value.length > MAX_NAME;
    setInvalid(bad);
    if (!bad) create.mutate(value);
  }

  const limit = create.error instanceof ApiError && create.error.code === 'limit_reached';
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2 print:hidden">
      <Input
        label={t('lists.newName')}
        value={name}
        maxLength={MAX_NAME}
        onChange={(event) => setName(event.target.value)}
        error={invalid ? t('lists.nameRequired') : undefined}
      />
      <div>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? t('lists.creating') : t('lists.create')}
        </Button>
      </div>
      {create.error ? (
        <p role="alert" className="font-medium text-critical-text">
          {limit ? t('lists.errors.listLimit') : t('lists.errors.create')}
        </p>
      ) : null}
    </form>
  );
}

function ListCard({ list }: { list: GearList }) {
  const t = useTranslations('gear');
  const queryClient = useQueryClient();
  const weight = useWeight();
  const [newItem, setNewItem] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const save = useMutation({
    mutationFn: (items: ListItemInput[]) => saveListItems(list.id, items),
    // Show the change at once; the list is read again afterwards, so a failure puts it back.
    onMutate: async (items) => {
      await queryClient.cancelQueries({ queryKey: listsKey });
      const previous = queryClient.getQueryData<{ items: GearList[] }>(listsKey);
      if (previous) {
        queryClient.setQueryData(listsKey, {
          ...previous,
          items: previous.items.map((entry) =>
            entry.id === list.id
              ? {
                  ...entry,
                  items: items.map((item, index) => ({
                    ...item,
                    id: item.id ?? `new-${index}`,
                  })),
                }
              : entry,
          ),
        });
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: listsKey }),
  });
  const remove = useMutation({
    mutationFn: () => deleteList(list.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: listsKey }),
  });

  const current = toInput(list);
  const iconByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const category of PICKER_CATEGORIES) {
      for (const key of CATALOG[category]) map.set(t(`catalog.items.${key}`), key);
    }
    return map;
  }, [t]);
  const selectedNames = new Set(list.items.map((item) => item.name));

  function togglePicked(name: string) {
    const existing = current.find((item) => item.name === name);
    save.mutate(
      existing
        ? current.filter((item) => item !== existing)
        : [...current, { name, checked: false, inventory_item_id: null, weight_g: null }],
    );
  }
  const checked = list.items.filter((item) => item.checked).length;

  function toggle(id: string) {
    save.mutate(
      current.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)),
    );
  }

  function add(event: FormEvent) {
    event.preventDefault();
    const name = newItem.trim();
    const bad = name.length === 0 || name.length > MAX_NAME;
    setInvalid(bad);
    if (bad) return;
    setNewItem('');
    save.mutate([...current, { name, checked: false, inventory_item_id: null, weight_g: null }]);
  }

  const itemLimit = save.error instanceof ApiError && save.error.code === 'limit_reached';
  const titleId = `gear-list-${list.id}`;

  return (
    <article
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-md border border-border p-4"
    >
      <h3 id={titleId} className="text-lg font-semibold">
        {list.name}
      </h3>
      <p className="text-sm">
        {t('lists.itemCount', { count: list.items.length })} ·{' '}
        {t('lists.checkedCount', { checked, total: list.items.length })}
      </p>
      <p className="font-medium">
        {t('lists.totalWeight', { weight: weight(list.total_weight_g) })}
      </p>
      {save.isError ? (
        <p role="alert" className="font-medium text-critical-text">
          {itemLimit ? t('lists.errors.itemLimit') : t('lists.errors.update')}
        </p>
      ) : null}
      {list.items.length === 0 ? (
        <p>{t('lists.noItems')}</p>
      ) : (
        <ul aria-label={t('lists.itemsLabel', { name: list.name })} className="flex flex-col">
          {list.items.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-2 border-b border-border last:border-b-0"
            >
              <input
                id={`gear-item-${item.id}`}
                type="checkbox"
                className="size-6 shrink-0"
                checked={item.checked}
                aria-describedby={`gear-item-${item.id}-weight`}
                onChange={() => toggle(item.id)}
              />
              <GearItemIcon itemKey={iconByName.get(item.name) ?? 'backpack'} />
              <label
                htmlFor={`gear-item-${item.id}`}
                className="flex min-h-11 flex-1 cursor-pointer flex-col justify-center"
              >
                <span className={item.checked ? 'line-through' : undefined}>{item.name}</span>
                <span id={`gear-item-${item.id}-weight`} className="text-sm text-text-muted">
                  {t('lists.itemWeight', { weight: weight(item.weight_g) })}
                </span>
              </label>
              <Button
                variant="ghost"
                className="print:hidden"
                aria-label={t('lists.removeItem', { name: item.name })}
                disabled={save.isPending}
                onClick={() => save.mutate(current.filter((entry) => entry.id !== item.id))}
              >
                {t('lists.remove')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <GearPicker selectedNames={selectedNames} disabled={save.isPending} onToggle={togglePicked} />
      <form onSubmit={add} noValidate className="flex flex-col gap-2 print:hidden">
        <p className="text-sm text-text-muted">{t('catalog.customHint')}</p>
        <Input
          label={t('lists.addItemLabel')}
          value={newItem}
          maxLength={MAX_NAME}
          onChange={(event) => setNewItem(event.target.value)}
          error={invalid ? t('lists.itemNameRequired') : undefined}
        />
        <div>
          <Button type="submit" disabled={save.isPending}>
            {t('lists.add')}
          </Button>
        </div>
      </form>
      {remove.isError ? (
        <p role="alert" className="font-medium text-critical-text">
          {t('lists.errors.delete')}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button variant="secondary" onClick={() => window.print()}>
          {t('lists.print')}
        </Button>
        {confirming ? (
          <>
            <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
              {t('lists.confirmDelete')}
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              {t('lists.cancelDelete')}
            </Button>
          </>
        ) : (
          <Button variant="ghost" onClick={() => setConfirming(true)}>
            {t('lists.delete')}
          </Button>
        )}
      </div>
    </article>
  );
}
