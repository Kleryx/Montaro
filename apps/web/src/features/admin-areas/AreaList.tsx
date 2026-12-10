'use client';

import { Badge, Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import { areasKey, listAreas } from './client';
import { errorKey } from './display';
import type { Area } from './schemas';

interface Props {
  onEdit: (area: Area) => void;
  onDelete: (area: Area) => void;
}

/** The massifs with their size and linked trails; editorial ones can be edited and deleted. */
export function AreaList({ onEdit, onDelete }: Props) {
  const t = useTranslations('admin-areas');
  const format = useFormatter();
  const query = useQuery({ queryKey: areasKey, queryFn: ({ signal }) => listAreas(signal) });

  if (query.isPending) return <Skeleton className="h-32" label={t('loading')} />;
  if (query.isError) {
    return (
      <Callout variant="critical" title={t('list.loadFailed')}>
        <p>{t(`errors.${errorKey(query.error)}`)}</p>
        <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </Callout>
    );
  }
  if (query.data.items.length === 0) {
    return <EmptyState illustration="/illustrations/admin.svg" title={t('list.empty')} headingLevel={3} />;
  }
  return (
    <ul className="space-y-3">
      {query.data.items.map((area) => (
        <li key={area.id} className="rounded-card border border-border bg-surface p-4 shadow-card">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{area.name}</h3>
            <Badge tone="neutral">
              {area.source === 'osm' ? t('list.imported') : t('list.editorial')}
            </Badge>
          </div>
          <p className="text-sm text-text-muted">
            {t('list.areaKm2', { km2: format.number(area.area_km2, { maximumFractionDigits: 1 }) })}
            {' · '}
            {area.trail_count === null
              ? t('list.trailsUnknown')
              : t('list.trails', { count: area.trail_count })}
          </p>
          {area.editable ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                aria-label={t('list.editLabel', { name: area.name })}
                onClick={() => onEdit(area)}
              >
                {t('list.edit')}
              </Button>
              <Button
                type="button"
                variant="danger"
                aria-label={t('list.deleteLabel', { name: area.name })}
                onClick={() => onDelete(area)}
              >
                {t('list.delete')}
              </Button>
            </div>
          ) : (
            <p className="mt-1 text-sm text-text-muted">{t('list.readOnly')}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
