'use client';

import {
  Badge,
  Button,
  Callout,
  Dialog,
  EmptyState,
  Input,
  SegmentedControl,
  Skeleton,
} from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import { alertsKey, expireAlert, listAlerts } from './client';
import { errorKey } from './display';
import type { Alert } from './schemas';

type Tab = 'active' | 'expired';

const SEVERITY_TONE = { info: 'neutral', warning: 'warning', critical: 'critical' } as const;

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Active alerts are those the API returns without `include_expired`, plus alerts that start later.
 * The rest of the full list is expired: the API does not show `expired_at`, so this is how the two
 * are told apart.
 */
export function splitAlerts(all: Alert[], active: Alert[], now: Date): Record<Tab, Alert[]> {
  const activeIds = new Set(active.map((alert) => alert.id));
  const result: Record<Tab, Alert[]> = { active: [], expired: [] };
  for (const alert of all) {
    const scheduled = new Date(alert.valid_from).getTime() > now.getTime();
    if (activeIds.has(alert.id) || scheduled) result.active.push(alert);
    else result.expired.push(alert);
  }
  return result;
}

function ExpireDialog({
  alert,
  onClose,
}: {
  alert: Alert | null;
  onClose: (expired: boolean) => void;
}) {
  const t = useTranslations('admin-alerts');
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (id: string) => expireAlert(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'alerts'] });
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
      open={alert !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t('expire.title')}
      description={alert ? t('expire.body', { title: alert.title.ro }) : undefined}
      closeLabel={t('expire.close')}
    >
      {alert ? (
        <div className="space-y-3">
          {mutation.isError ? (
            <p role="alert" className="font-semibold text-critical-text">
              {t('expire.failed')} {t(`errors.${errorKey(mutation.error)}`)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="danger"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(alert.id)}
            >
              {t('expire.confirm')}
            </Button>
            <Button type="button" variant="secondary" onClick={close}>
              {t('expire.cancel')}
            </Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}

interface Props {
  onNew: () => void;
  onEdit: (alert: Alert) => void;
  /** Called after an alert was expired, to confirm it to the user. */
  onExpired: () => void;
}

/** Active and expired alerts, with search by title; "Expiră acum" asks for confirmation. */
export function AlertList({ onNew, onEdit, onExpired }: Props) {
  const t = useTranslations('admin-alerts');
  const format = useFormatter();
  const [tab, setTab] = useState<Tab>('active');
  const [search, setSearch] = useState('');
  const [toExpire, setToExpire] = useState<Alert | null>(null);
  const all = useQuery({
    queryKey: alertsKey(true),
    queryFn: ({ signal }) => listAlerts(true, signal),
  });
  const active = useQuery({
    queryKey: alertsKey(false),
    queryFn: ({ signal }) => listAlerts(false, signal),
  });

  const split = useMemo(
    () =>
      all.data && active.data ? splitAlerts(all.data.items, active.data.items, new Date()) : null,
    [all.data, active.data],
  );
  const needle = normalize(search.trim());
  const shown = (split?.[tab] ?? []).filter(
    (alert) =>
      !needle ||
      normalize(alert.title.ro).includes(needle) ||
      normalize(alert.title.en ?? '').includes(needle),
  );
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label={t('list.tabsLabel')}
          value={tab}
          onValueChange={(value) => setTab(value as Tab)}
          options={[
            { value: 'active', label: t('list.active') },
            { value: 'expired', label: t('list.expired') },
          ]}
        />
        <Button type="button" onClick={onNew}>
          {t('new')}
        </Button>
      </div>
      <Input
        type="search"
        label={t('list.searchLabel')}
        hint={t('list.searchHint')}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />

      {all.isPending || active.isPending ? (
        <Skeleton className="h-32" label={t('loading')} />
      ) : null}
      {all.isError || active.isError ? (
        <Callout variant="critical" title={t('list.loadFailed')}>
          <p>{t(`errors.${errorKey(all.error ?? active.error)}`)}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              void all.refetch();
              void active.refetch();
            }}
          >
            {t('retry')}
          </Button>
        </Callout>
      ) : null}
      {split && shown.length === 0 ? (
        <EmptyState illustration="/illustrations/reports.svg" title={needle ? t('list.noMatch') : t('list.empty')} headingLevel={2} />
      ) : null}
      {split && shown.length > 0 ? (
        <ul className="space-y-3">
          {shown.map((alert) => (
            <li key={alert.id} className="rounded-card border border-border bg-surface p-4 shadow-card">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={SEVERITY_TONE[alert.severity]}>
                  {t(`severity.${alert.severity}`)}
                </Badge>
                <Badge>{t(`types.${alert.type}`)}</Badge>
                {alert.recurrence ? <Badge>{t('recurrence.listBadge')}</Badge> : null}
                {alert.recurrence ? (
                  <Badge tone={alert.active_now ? 'warning' : 'neutral'}>
                    {alert.active_now === undefined
                      ? t('recurrence.activeUnknown')
                      : alert.active_now
                        ? t('recurrence.activeNow')
                        : t('recurrence.inactiveNow')}
                  </Badge>
                ) : null}
              </div>
              <h2 className="mt-1 text-lg font-semibold">{alert.title.ro}</h2>
              <p className="text-sm text-text-muted">
                {alert.valid_until
                  ? t('list.validityUntil', {
                      from: date(alert.valid_from),
                      until: date(alert.valid_until),
                    })
                  : `${t('list.validity', { from: date(alert.valid_from) })}. ${t('list.noEnd')}`}
              </p>
              <p className="text-sm text-text-muted">
                {t('list.source', { name: alert.source.name })}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  aria-label={t('list.editFor', { title: alert.title.ro })}
                  onClick={() => onEdit(alert)}
                >
                  {t('list.edit')}
                </Button>
                {tab === 'active' ? (
                  <Button
                    type="button"
                    variant="danger"
                    aria-label={t('list.expireFor', { title: alert.title.ro })}
                    onClick={() => setToExpire(alert)}
                  >
                    {t('list.expireNow')}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <ExpireDialog
        alert={toExpire}
        onClose={(expired) => {
          setToExpire(null);
          if (expired) onExpired();
        }}
      />
    </div>
  );
}
