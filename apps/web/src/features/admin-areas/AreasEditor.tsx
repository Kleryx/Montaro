'use client';

import { Button, Callout, Dialog } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';

import { AdminSection } from '../admin-shell/AdminSection';
import { AdminPageHeader } from '../admin-shell/ui';

import { AreaForm } from './AreaForm';
import { AreaList } from './AreaList';
import { AreasMap } from './AreasMap';
import { areasKey, deleteArea, listAreas } from './client';
import { errorKey } from './display';
import { type Position, pointsFromGeometry } from './geometry';
import type { Area } from './schemas';

const NOOP = () => undefined;

type View = { kind: 'list' } | { kind: 'form'; area: Area | null };

function DeleteDialog({
  area,
  onClose,
}: {
  area: Area | null;
  onClose: (deleted: boolean) => void;
}) {
  const t = useTranslations('admin-areas');
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (id: string) => deleteArea(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: areasKey });
      mutation.reset();
      onClose(true);
    },
  });
  const close = () => {
    mutation.reset();
    onClose(false);
  };
  return (
    <Dialog
      open={area !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t('delete.title')}
      description={area ? t('delete.body', { name: area.name }) : undefined}
      closeLabel={t('delete.close')}
    >
      {area ? (
        <div className="space-y-3">
          {mutation.isError ? (
            <p role="alert" className="font-semibold text-critical-text">
              {t('delete.failed')} {t(`errors.${errorKey(mutation.error)}`)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="danger"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(area.id)}
            >
              {t('delete.confirm')}
            </Button>
            <Button type="button" variant="secondary" onClick={close}>
              {t('delete.cancel')}
            </Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}

/** `/admin/areas`: editors and admins draw, edit and delete the editorial massif outlines. */
export function AreasEditor() {
  const t = useTranslations('admin-areas');
  const [view, setView] = useState<View>({ kind: 'list' });
  const [points, setPoints] = useState<Position[]>([]);
  const [initialPoints, setInitialPoints] = useState<Position[] | null>(null);
  const [toDelete, setToDelete] = useState<Area | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Shares the cache of the list, so the map has the same data without another request.
  const areas = useQuery({ queryKey: areasKey, queryFn: ({ signal }) => listAreas(signal) });

  const open = (area: Area | null) => {
    const stored = area ? pointsFromGeometry(area.geometry) : [];
    setInitialPoints(area ? stored : []);
    setPoints(stored ?? []);
    setNotice(null);
    setView({ kind: 'form', area });
  };
  const close = () => {
    setPoints([]);
    setView({ kind: 'list' });
  };
  const add = useCallback((point: Position) => {
    setPoints((current) => [...current, point]);
  }, []);

  const editing = view.kind === 'form' ? view.area : null;

  return (
    <AdminSection path="areas">
      <AdminPageHeader title={t('title')} description={t('intro')} />
      <Callout variant="info" title={t('disclaimer')} className="mb-4" />
      <div aria-live="polite">{notice ? <Callout variant="success" title={notice} className="mt-3" /> : null}</div>

      <div className="mt-4 space-y-4">
        <AreasMap
          areas={areas.data?.items ?? []}
          hiddenId={editing?.id ?? null}
          points={view.kind === 'form' ? points : []}
          focus={editing}
          onAdd={view.kind === 'form' ? add : NOOP}
        />
        {view.kind === 'list' ? (
          <section aria-labelledby="areas-list-title" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="areas-list-title" className="text-xl font-semibold">
                {t('list.title')}
              </h2>
              <Button type="button" onClick={() => open(null)}>
                {t('new')}
              </Button>
            </div>
            <AreaList onEdit={open} onDelete={setToDelete} />
          </section>
        ) : (
          <section aria-labelledby="areas-form-title" className="space-y-3">
            <h2 id="areas-form-title" className="text-xl font-semibold">
              {view.area ? t('form.editTitle') : t('form.newTitle')}
            </h2>
            <AreaForm
              key={view.area?.id ?? 'new'}
              area={view.area}
              points={points}
              onPointsChange={setPoints}
              initialPoints={initialPoints}
              onSaved={(kind) => {
                setNotice(t(`notice.${kind}`));
                close();
              }}
              onCancel={close}
            />
          </section>
        )}
      </div>
      <DeleteDialog
        area={toDelete}
        onClose={(deleted) => {
          if (deleted) setNotice(t('notice.deleted'));
          setToDelete(null);
        }}
      />
    </AdminSection>
  );
}
