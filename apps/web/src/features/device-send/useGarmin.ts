import { useQuery } from '@tanstack/react-query';

import { fetchIntegrations, integrationsKey } from '@/features/account-connections/client';

/** Whether the user has Garmin connected and working; anonymous users and errors give `false`. */
export function useGarminReady(): boolean {
  const query = useQuery({
    queryKey: integrationsKey,
    queryFn: ({ signal }) => fetchIntegrations(signal),
    retry: false,
  });
  const garmin = query.data?.items.find((item) => item.provider === 'garmin');
  return Boolean(garmin?.enabled && garmin.connected && garmin.status === 'active');
}
