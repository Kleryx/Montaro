'use client';

import { Button, Callout, Dialog, EmptyState } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';

import { collectionsKey, createCollection, fetchCollections } from './api';
import { errorKey } from './errors';
import { CopyLinkButton } from './CopyLinkButton';
import { NewCollectionForm } from './NewCollectionForm';
import { ShareLinkDialog } from './ShareLinkDialog';

/** The "Collections" tab of `/saved`: the user's collections and "New collection". */
export function CollectionsTab() {
  const t = useTranslations('collections');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [sharedId, setSharedId] = useState<string | null>(null);
  const query = useQuery({
    queryKey: collectionsKey,
    queryFn: ({ signal }) => fetchCollections(undefined, signal),
  });
  const create = useMutation({
    mutationFn: createCollection,
    onSuccess: async (created) => {
      setCreating(false);
      if (created.visibility === 'link') setSharedId(created.id);
      await queryClient.invalidateQueries({ queryKey: collectionsKey });
    },
  });

  let body;
  if (query.isPending) {
    body = <p role="status">{t('list.loading')}</p>;
  } else if (query.isError) {
    body = (
      <Callout variant="critical" title={t('list.loadFailed')}>
        <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
          {t('list.retry')}
        </Button>
      </Callout>
    );
  } else if (query.data.items.length === 0) {
    body = <EmptyState title={t('list.empty')} illustration="/illustrations/collections.svg" />;
  } else {
    body = (
      <ul aria-label={t('list.label')} className="flex flex-col gap-3">
        {query.data.items.map((collection) => (
          <li
            key={collection.id}
            className="flex flex-col gap-1 rounded-lg border border-border bg-surface p-3 text-text"
          >
            <Link
              href={`/collections/${encodeURIComponent(collection.id)}`}
              className="inline-flex min-h-11 items-center text-base font-semibold underline-offset-2 hover:underline"
            >
              {collection.name}
            </Link>
            <p className="text-sm text-text-muted">
              {t('list.itemCount', { count: collection.item_count })} ·{' '}
              {t(`visibility.${collection.visibility}`)}
            </p>
            <p className="text-sm text-text-muted">
              {t('list.modifiedOn', {
                date: format.dateTime(new Date(collection.updated_at), { dateStyle: 'medium' }),
              })}
            </p>
            {collection.visibility === 'link' ? (
              <CopyLinkButton collectionId={collection.id} />
            ) : null}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div data-slot="collections-tab" className="flex flex-col gap-4">
      <Button type="button" className="self-start" onClick={() => setCreating(true)}>
        {t('list.new')}
      </Button>
      {body}
      <Dialog
        open={creating}
        onOpenChange={setCreating}
        title={t('new.title')}
        closeLabel={t('new.close')}
      >
        <NewCollectionForm
          busy={create.isPending}
          error={create.isError ? t(`errors.${errorKey(create.error)}`) : null}
          onSubmit={(values) => create.mutate(values)}
          onCancel={() => setCreating(false)}
        />
      </Dialog>
      <ShareLinkDialog collectionId={sharedId} onClose={() => setSharedId(null)} />
    </div>
  );
}
