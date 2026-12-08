import { ApiError } from '@/lib/api';

/** The `collections.errors.*` key of a failed request. */
export function errorKey(error: unknown): 'limit' | 'notFound' | 'offline' | 'failed' {
  if (error instanceof ApiError) {
    if (error.code === 'collection_limit_reached') return 'limit';
    if (error.code === 'not_found' || error.code === 'collection_item_not_found') {
      return 'notFound';
    }
    if (error.code === 'network_error') return 'offline';
  }
  return 'failed';
}
