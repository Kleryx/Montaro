'use client';

import { Button, Callout, Checkbox, Dialog, FolderPlusIcon } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';
import { routing } from '@/i18n/routing';
import { ApiError } from '@/lib/api';
import { navigate } from '@/features/planner-save/pending';

import {
  collectionKey,
  collectionsKey,
  createCollection,
  fetchCollection,
  fetchCollections,
  type ItemRef,
  replaceItems,
} from './api';
import { errorKey } from './errors';
import { NewCollectionForm } from './NewCollectionForm';

/** "Add to collection" on the trail page: a dialog with the user's collections and a new one. */
export function AddToCollectionButton({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('collections');
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const item: ItemRef = { type: 'trail', id: trail.id };
  const key = [...collectionsKey, 'contains', trail.id] as const;

  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => fetchCollections(item, signal),
    enabled: open,
    retry: false,
  });

  // The whole list is replaced, so the current one is read first.
  const toggle = useMutation({
    mutationFn: async ({ id, add }: { id: string; add: boolean }) => {
      const current = await fetchCollection(id);
      const refs = current.items.map(({ type, id: itemId }) => ({ type, id: itemId }));
      const without = refs.filter((ref) => !(ref.type === item.type && ref.id === item.id));
      await replaceItems(id, add ? [...without, item] : without);
    },
    onSettled: async (_data, _error, { id }) => {
      await queryClient.invalidateQueries({ queryKey: key });
      await queryClient.invalidateQueries({ queryKey: collectionKey(id) });
    },
  });

  const create = useMutation({
    mutationFn: async (values: { name: string; visibility: 'private' | 'link' | 'public' }) => {
      const created = await createCollection(values);
      await replaceItems(created.id, [item]);
    },
    onSuccess: async () => {
      setCreating(false);
      await queryClient.invalidateQueries({ queryKey: collectionsKey });
    },
  });

  function openDialog() {
    toggle.reset();
    create.reset();
    setCreating(false);
    setOpen(true);
  }

  const anonymous = query.error instanceof ApiError && query.error.status === 401 ? true : false;
  function goToLogin() {
    const prefix = locale === routing.defaultLocale ? '' : `/${locale}`;
    const path = window.location.pathname;
    const here = `${prefix && path.startsWith(prefix) ? path.slice(prefix.length) || '/' : path}${window.location.search}`;
    navigate(`${prefix}/login?next=${encodeURIComponent(here)}`);
  }

  let body;
  if (query.isPending) {
    body = <p role="status">{t('list.loading')}</p>;
  } else if (anonymous) {
    body = (
      <div className="flex flex-col items-start gap-3">
        <p>{t('add.loginRequired')}</p>
        <Button type="button" onClick={goToLogin}>
          {t('add.login')}
        </Button>
      </div>
    );
  } else if (query.isError) {
    body = <Callout variant="critical" title={t('list.loadFailed')} />;
  } else if (creating) {
    body = (
      <NewCollectionForm
        busy={create.isPending}
        error={create.isError ? t(`errors.${errorKey(create.error)}`) : null}
        onSubmit={(values) => create.mutate(values)}
        onCancel={() => setCreating(false)}
      />
    );
  } else {
    body = (
      <div className="flex flex-col gap-3">
        {query.data.items.length === 0 ? <p>{t('add.none')}</p> : null}
        <ul aria-label={t('list.label')} className="flex flex-col gap-1">
          {query.data.items.map((collection) => (
            <li key={collection.id}>
              <Checkbox
                label={collection.name}
                checked={collection.contains === true}
                disabled={toggle.isPending}
                onCheckedChange={(checked) =>
                  toggle.mutate({ id: collection.id, add: checked === true })
                }
              />
            </li>
          ))}
        </ul>
        {toggle.isError ? (
          <p role="alert" className="font-medium text-critical-text">
            {t(`errors.${errorKey(toggle.error)}`)}
          </p>
        ) : null}
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() => setCreating(true)}
        >
          {t('list.new')}
        </Button>
      </div>
    );
  }

  return (
    <>
      <Button type="button" variant="secondary" onClick={openDialog}>
        <FolderPlusIcon />
        {t('add.button')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={creating ? t('new.title') : t('add.title')}
        description={trail.name}
        closeLabel={t('add.close')}
      >
        {body}
      </Dialog>
    </>
  );
}
