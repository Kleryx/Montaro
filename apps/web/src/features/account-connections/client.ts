import { API_URL, apiFetch } from '@/lib/api';

import { acceptedSchema, emptySchema, integrationsSchema, type Provider } from './schemas';

export const integrationsKey = ['account-connections', 'integrations'] as const;

/** Where the provider sends the user back after connecting. */
export const CONNECTIONS_PATH = '/account/connections';

export function fetchIntegrations(signal?: AbortSignal) {
  return apiFetch('/api/v1/integrations', { schema: integrationsSchema, signal });
}

/** The API answers with a `302` to the provider, so the browser navigates to it. */
export function connectUrl(provider: Provider): string {
  const url = new URL(`/api/v1/integrations/${provider}/connect`, API_URL);
  url.searchParams.set('next', CONNECTIONS_PATH);
  return url.href;
}

export function disconnectIntegration(provider: Provider) {
  return apiFetch(`/api/v1/integrations/${provider}`, { method: 'DELETE', schema: emptySchema });
}

export function syncIntegration(provider: Provider) {
  return apiFetch(`/api/v1/integrations/${provider}/sync`, {
    method: 'POST',
    schema: acceptedSchema,
  });
}
