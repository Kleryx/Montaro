import { apiFetch } from '@/lib/api';

import { storageStatsSchema } from './schemas';

export const storageStatsKey = ['admin', 'photo-storage'] as const;

export function fetchStorageStats(signal?: AbortSignal) {
  return apiFetch('/api/v1/admin/photos/storage', { schema: storageStatsSchema, signal });
}
