'use client';

import { Button, Callout, EmptyState, UnknownValue } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { formatLength } from '@/features/trail-page/format';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  type Collection,
  type CollectionItem,
  collectionKey,
  collectionsKey,
  fetchCollection,
  fetchCollections,
  type ItemRef,
  moveItem,
  replaceItems,
} from './api';
import { errorKey } from './errors';

function refsOf(collection: Collection): ItemRef[] {
  return collection.items.map(({ type, id }) => ({ type, id }));
}

/** `/collections/[id]`: name, description, author and the items, which the owner can reorder. */
export function CollectionPage({ id }: { id: string }) {
  const t = useTranslations('collections');
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const query = useQuery({
    queryKey: collectionKey(id),
    queryFn: ({ signal }) => fetchCollection(id, signal),
  });
  // The API does not say who is reading: the owner is who finds the collection in their list.
  const mine = useQuery({
    queryKey: collectionsKey,
    queryFn: ({ signal }) => fetchCollections(undefined, signal),
    retry: false,
  });
  const isOwner = mine.data?.items.some((collection) => collection.id === id) ?? false;

  const change = useMutation({
    mutationFn: (items: ItemRef[]) => replaceItems(id, items),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: collectionKey(id) });
      await queryClient.invalidateQueries({ queryKey: collectionsKey });
    },
  });

  if (query.isPending) return <p role="status">{t('page.loading')}</p>;
  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="mx-auto max-w-page p-4">
        <Callout variant="critical" title={missing ? t('page.notFound') : t('page.loadFailed')} />
      </div>
    );
  }

  const collection = query.data;
  const refs = refsOf(collection);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  }

  return (
    <div className="mx-auto flex max-w-page flex-col gap-4 p-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold">{collection.name}</h1>
        {collection.description ? <p>{collection.description}</p> : null}
        <p className="text-sm text-text-muted">
          {t('page.by', { name: collection.owner.display_name })} ·{' '}
          {t(`visibility.${collection.visibility}`)}
        </p>
        {collection.visibility !== 'private' ? (
          <Button
            type="button"
            variant="secondary"
            className="self-start"
            onClick={() => void copyLink()}
          >
            {copied ? t('page.copied') : t('page.copyLink')}
          </Button>
        ) : null}
        {copyFailed ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {t('errors.copyFailed')}
          </p>
        ) : null}
      </header>
      {change.isError ? (
        <p role="alert" className="font-medium text-critical-text">
          {t(`errors.${errorKey(change.error)}`)}
        </p>
      ) : null}
      {collection.items.length === 0 ? (
        <EmptyState title={t('page.empty')} headingLevel={2} illustration="/illustrations/collections.svg" />
      ) : (
        <ul aria-label={t('page.itemsLabel')} className="flex flex-col gap-3">
          {collection.items.map((item, index) => (
            <ItemCard
              key={`${item.type}-${item.id}`}
              item={item}
              owner={isOwner}
              first={index === 0}
              last={index === collection.items.length - 1}
              busy={change.isPending}
              onUp={() => change.mutate(moveItem(refs, index, index - 1))}
              onDown={() => change.mutate(moveItem(refs, index, index + 1))}
              onRemove={() => change.mutate(refs.filter((_, at) => at !== index))}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function ItemCard({
  item,
  owner,
  first,
  last,
  busy,
  onUp,
  onDown,
  onRemove,
}: {
  item: CollectionItem;
  owner: boolean;
  first: boolean;
  last: boolean;
  busy: boolean;
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations('collections');
  const format = useFormatter();
  const unknown = <UnknownValue label={t('item.unknown')} />;
  const trail = item.trail;
  const plan = item.plan;
  const name = trail?.name ?? plan?.name ?? '';
  const href = trail
    ? `/trails/${encodeURIComponent(trail.slug)}`
    : `/plan?plan=${encodeURIComponent(item.id)}`;
  const length = trail?.length_m ?? plan?.stats.length_m ?? null;
  const ascent = trail?.ascent_m ?? plan?.stats.ascent_m ?? null;
  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    format.number(value, options);

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 text-text">
      <article aria-labelledby={`item-${item.type}-${item.id}`} className="flex flex-col gap-2">
        <h2 id={`item-${item.type}-${item.id}`} className="text-base font-semibold">
          <Link
            href={href}
            className="underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            {name}
          </Link>
        </h2>
        <p className="text-sm text-text-muted">
          {item.type === 'trail' ? t('item.trail') : t('item.plan')}
        </p>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          <div>
            <dt className="text-text-muted">{t('item.length')}</dt>
            <dd className="font-medium">
              {length === null ? unknown : formatLength(length, number)}
            </dd>
          </div>
          <div>
            <dt className="text-text-muted">{t('item.ascent')}</dt>
            <dd className="font-medium">
              {ascent === null ? unknown : `${number(Math.round(ascent))} m`}
            </dd>
          </div>
        </dl>
        {owner ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={first || busy}
              aria-label={t('item.upLabel', { name })}
              onClick={onUp}
            >
              {t('item.up')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={last || busy}
              aria-label={t('item.downLabel', { name })}
              onClick={onDown}
            >
              {t('item.down')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              aria-label={t('item.removeLabel', { name })}
              onClick={onRemove}
            >
              {t('item.remove')}
            </Button>
          </div>
        ) : null}
      </article>
    </li>
  );
}
