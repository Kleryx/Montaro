'use client';

import { Callout, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { fetchIntegrations, integrationsKey } from './client';
import { callbackErrorKey, connectionsErrorKey } from './errors';
import { ProviderRow } from './ProviderRow';
import { isProvider, type Provider } from './schemas';

/** Display names for the `?connected=` message, before the list has loaded. */
const PROVIDER_NAMES: Record<Provider, string> = {
  strava: 'Strava',
  garmin: 'Garmin',
  suunto: 'Suunto',
  coros: 'COROS',
  polar: 'Polar',
  wahoo: 'Wahoo',
};

export interface ConnectionsProps {
  /** `?connected=<provider>` after a successful connection. */
  connected?: string | null;
  /** `?error=<code>` after a failed connection. */
  error?: string | null;
}

/** `/account/connections`: connect and disconnect activity services. */
export function Connections({ connected = null, error = null }: ConnectionsProps) {
  const t = useTranslations('account-connections');
  const integrations = useQuery({
    queryKey: integrationsKey,
    queryFn: ({ signal }) => fetchIntegrations(signal),
  });

  const items = integrations.data?.items ?? [];
  const connectedName = isProvider(connected)
    ? (items.find((item) => item.provider === connected)?.name ?? PROVIDER_NAMES[connected])
    : null;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p>{t('intro')}</p>
        <p>{t('privacy')}</p>
      </header>
      {error ? (
        <Callout variant="critical" title={t('callback.errorTitle')}>
          {t(`callback.errors.${callbackErrorKey(error)}`)}
        </Callout>
      ) : null}
      {!error && connectedName ? (
        <Callout title={t('callback.connected', { name: connectedName })} />
      ) : null}
      {integrations.isPending ? <Skeleton className="h-40" label={t('loading')} /> : null}
      {integrations.isError ? (
        <Callout variant="critical" title={t('loadError')}>
          {t(`errors.${connectionsErrorKey(integrations.error)}`)}
        </Callout>
      ) : null}
      {integrations.isSuccess && items.length === 0 ? <p>{t('empty')}</p> : null}
      {items.length > 0 ? (
        <ul className="flex flex-col gap-4">
          {items.map((item) => (
            <ProviderRow key={item.provider} item={item} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
