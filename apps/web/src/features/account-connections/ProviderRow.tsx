'use client';

import { Badge, Button, Callout, Dialog } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { connectUrl, disconnectIntegration, integrationsKey, syncIntegration } from './client';
import { connectionsErrorKey } from './errors';
import type { Integration } from './schemas';

export type RowState = 'unavailable' | 'error' | 'connected' | 'disconnected';

/** What the row shows, from the API answer alone. */
export function rowState(item: Integration): RowState {
  if (!item.enabled) return 'unavailable';
  if (item.status === 'error' || item.status === 'revoked') return 'error';
  if (item.connected) return 'connected';
  return 'disconnected';
}

const TONES = {
  unavailable: 'neutral',
  error: 'critical',
  connected: 'brand',
  disconnected: 'neutral',
} as const;

export function ProviderRow({ item }: { item: Integration }) {
  const t = useTranslations('account-connections');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const state = rowState(item);
  const titleId = `provider-${item.provider}`;
  const refresh = () => queryClient.invalidateQueries({ queryKey: integrationsKey });

  const disconnect = useMutation({
    mutationFn: () => disconnectIntegration(item.provider),
    onMutate: () => {
      setAlert(null);
      setNotice(null);
    },
    onSuccess: async () => {
      setConfirming(false);
      setNotice(t('disconnected', { name: item.name }));
      await refresh();
    },
    onError: (failure) => {
      setConfirming(false);
      setAlert(t(`errors.${connectionsErrorKey(failure)}`));
    },
  });

  const sync = useMutation({
    mutationFn: () => syncIntegration(item.provider),
    onMutate: () => {
      setAlert(null);
      setNotice(null);
    },
    onSuccess: async () => {
      setNotice(t('syncStarted', { name: item.name }));
      await refresh();
    },
    onError: (failure) => setAlert(t(`errors.${connectionsErrorKey(failure)}`)),
  });

  const lastSync = item.last_sync_at
    ? format.dateTime(new Date(item.last_sync_at), { dateStyle: 'medium', timeStyle: 'short' })
    : t('unknown');
  const busy = disconnect.isPending || sync.isPending;

  return (
    <li
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-lg border border-border p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="text-lg font-semibold">
            {item.name}
          </h2>
          {item.provider === 'strava' ? (
            <p className="text-sm text-text-muted">{t('poweredByStrava')}</p>
          ) : null}
          <span>
            <Badge tone={TONES[state]}>{t(`status.${state}`)}</Badge>
          </span>
          {item.connected || item.last_sync_at ? (
            <span>{t('lastSync', { date: lastSync })}</span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-3">
          {state === 'unavailable' ? (
            <Button type="button" disabled>
              {t('actions.connect')}
            </Button>
          ) : null}
          {state === 'disconnected' || state === 'error' ? (
            <Button asChild>
              <a
                href={connectUrl(item.provider)}
                aria-label={t(
                  state === 'error' ? 'actions.reconnectLabel' : 'actions.connectLabel',
                  {
                    name: item.name,
                  },
                )}
              >
                {t(state === 'error' ? 'actions.reconnect' : 'actions.connect')}
              </a>
            </Button>
          ) : null}
          {state === 'connected' ? (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => sync.mutate()}
              aria-label={t('actions.syncLabel', { name: item.name })}
            >
              {sync.isPending ? t('actions.syncing') : t('actions.sync')}
            </Button>
          ) : null}
          {item.connected && state !== 'unavailable' ? (
            <Dialog
              open={confirming}
              onOpenChange={setConfirming}
              title={t('confirm.title', { name: item.name })}
              description={t('confirm.description')}
              closeLabel={t('close')}
              trigger={
                <Button
                  type="button"
                  variant="danger"
                  disabled={busy}
                  aria-label={t('actions.disconnectLabel', { name: item.name })}
                >
                  {t('actions.disconnect')}
                </Button>
              }
            >
              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  variant="danger"
                  disabled={disconnect.isPending}
                  onClick={() => disconnect.mutate()}
                >
                  {disconnect.isPending ? t('confirm.submitting') : t('confirm.submit')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={disconnect.isPending}
                  onClick={() => setConfirming(false)}
                >
                  {t('confirm.cancel')}
                </Button>
              </div>
            </Dialog>
          ) : null}
        </div>
      </div>
      {state === 'unavailable' ? <p>{t('unavailableHint')}</p> : null}
      {alert ? <Callout variant="critical" title={alert} /> : null}
      {notice ? <Callout title={notice} /> : null}
    </li>
  );
}
