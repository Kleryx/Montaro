'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { ApiError } from '@/lib/api';

import {
  createInventoryItem,
  deleteInventoryItem,
  fetchInventory,
  inventoryKey,
  updateInventoryItem,
} from './client';
import {
  EMPTY_FORM,
  fromItem,
  type InventoryFormValues,
  parseWeight,
  validateInventory,
} from './inventoryForm';
import { ExpiryBadge } from './ExpiryBadge';
import { LoginRequired } from './LoginRequired';
import { INVENTORY_CATEGORIES, type InventoryCategory, type InventoryItem } from './schemas';
import { useWeight } from './weight';

export function InventorySection() {
  const t = useTranslations('gear');
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const query = useQuery({
    queryKey: inventoryKey,
    queryFn: ({ signal }) => fetchInventory(signal),
    retry: false,
  });

  let body;
  if (query.isPending) {
    body = <p role="status">{t('inventory.loading')}</p>;
  } else if (query.error instanceof ApiError && query.error.status === 401) {
    body = <LoginRequired />;
  } else if (query.isError) {
    body = (
      <div className="flex flex-col gap-2">
        <Callout variant="critical" title={t('inventory.errors.load')} />
        <Button className="self-start" variant="secondary" onClick={() => void query.refetch()}>
          {t('section.retry')}
        </Button>
      </div>
    );
  } else {
    body = (
      <>
        <InventoryForm key={editing?.id ?? 'new'} item={editing} onDone={() => setEditing(null)} />
        {query.data.items.length === 0 ? (
          <p>{t('inventory.empty')}</p>
        ) : (
          <ul aria-label={t('inventory.yourItems')} className="flex flex-col gap-3">
            {query.data.items.map((item) => (
              <li key={item.id}>
                <InventoryRow
                  item={item}
                  onEdit={() => setEditing(item)}
                  onDeleted={() => editing?.id === item.id && setEditing(null)}
                />
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  return (
    <section aria-labelledby="gear-inventory-title" className="flex flex-col gap-4 print:hidden">
      <h2 id="gear-inventory-title" className="text-xl font-semibold">
        {t('page.inventoryTitle')}
      </h2>
      {body}
    </section>
  );
}

function InventoryRow({
  item,
  onEdit,
  onDeleted,
}: {
  item: InventoryItem;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const t = useTranslations('gear');
  const format = useFormatter();
  const weight = useWeight();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteInventoryItem(item.id),
    onSuccess: async () => {
      onDeleted();
      await queryClient.invalidateQueries({ queryKey: inventoryKey });
    },
  });

  const expires = item.expires_on ? parseDay(item.expires_on) : null;
  const titleId = `inventory-${item.id}`;
  return (
    <article
      aria-labelledby={titleId}
      className="flex flex-col gap-2 rounded-md border border-border p-3"
    >
      <h3 id={titleId} className="font-semibold">
        {item.name}
      </h3>
      <ExpiryBadge expiresOn={item.expires_on} />
      <p className="text-sm">
        {t(`inventory.categories.${item.category}`)} ·{' '}
        {t('inventory.weightLine', { weight: weight(item.weight_g) })}
      </p>
      <p className="text-sm">
        {expires
          ? t('inventory.expiresLine', {
              date: format.dateTime(expires, { dateStyle: 'long' }),
            })
          : t('inventory.noExpiry')}
      </p>
      {item.notes ? <p className="text-sm text-text-muted">{item.notes}</p> : null}
      {remove.isError ? (
        <p role="alert" className="font-medium text-critical-text">
          {t('inventory.errors.delete')}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          aria-label={t('inventory.edit', { name: item.name })}
          onClick={onEdit}
        >
          {t('inventory.editShort')}
        </Button>
        <Button
          variant="ghost"
          aria-label={t('inventory.delete', { name: item.name })}
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
        >
          {t('lists.remove')}
        </Button>
      </div>
    </article>
  );
}

/** `YYYY-MM-DD` as a local date (not UTC), so the day never shifts. */
function parseDay(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function InventoryForm({ item, onDone }: { item: InventoryItem | null; onDone: () => void }) {
  const t = useTranslations('gear');
  const queryClient = useQueryClient();
  const categoryId = useId();
  const [values, setValues] = useState<InventoryFormValues>(item ? fromItem(item) : EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<'name' | 'weight' | 'notes', string>>>({});

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: values.name.trim(),
        category: values.category,
        weight_g: parseWeight(values.weight),
        notes: values.notes,
        expires_on: values.expiresOn === '' ? null : values.expiresOn,
      };
      return item ? updateInventoryItem(item.id, body) : createInventoryItem(body);
    },
    onSuccess: async () => {
      setValues(EMPTY_FORM);
      onDone();
      await queryClient.invalidateQueries({ queryKey: inventoryKey });
    },
  });

  const set = <K extends keyof InventoryFormValues>(key: K, value: InventoryFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));
  const message = (key?: string) => (key ? t(`inventory.validation.${key}`) : undefined);

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateInventory(values);
    setErrors(found);
    if (Object.keys(found).length === 0) save.mutate();
  }

  const limit = save.error instanceof ApiError && save.error.code === 'limit_reached';
  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-3 rounded-md border border-border p-4"
    >
      <h3 className="text-lg font-semibold">
        {item ? t('inventory.formEdit') : t('inventory.formAdd')}
      </h3>
      <Input
        label={t('inventory.name')}
        value={values.name}
        maxLength={80}
        autoComplete="off"
        onChange={(event) => set('name', event.target.value)}
        error={message(errors.name)}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={categoryId} className="text-sm font-medium text-text">
          {t('inventory.category')}
        </label>
        <select
          id={categoryId}
          className="h-11 rounded-md border border-border-strong bg-surface px-3 text-base text-text"
          value={values.category}
          onChange={(event) => set('category', event.target.value as InventoryCategory)}
        >
          {INVENTORY_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {t(`inventory.categories.${category}`)}
            </option>
          ))}
        </select>
      </div>
      <Input
        label={t('inventory.weight')}
        inputMode="numeric"
        value={values.weight}
        onChange={(event) => set('weight', event.target.value)}
        error={message(errors.weight)}
      />
      <Input
        label={t('inventory.notes')}
        value={values.notes}
        onChange={(event) => set('notes', event.target.value)}
        error={message(errors.notes)}
      />
      <Input
        label={t('inventory.expiresOn')}
        type="date"
        value={values.expiresOn}
        onChange={(event) => set('expiresOn', event.target.value)}
      />
      {save.error ? (
        <p role="alert" className="font-medium text-critical-text">
          {limit ? t('inventory.errors.limit') : t('inventory.errors.save')}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending
            ? t('inventory.saving')
            : item
              ? t('inventory.save')
              : t('inventory.saveAdd')}
        </Button>
        {item ? (
          <Button variant="ghost" onClick={onDone}>
            {t('inventory.cancel')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
