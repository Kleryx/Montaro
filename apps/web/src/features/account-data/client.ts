import { apiFetch } from '@/lib/api';

import { deletionSchema, emptySchema, exportRequestSchema, exportsSchema } from './schemas';

export const exportsKey = ['account-data', 'exports'] as const;

export function requestExport() {
  return apiFetch('/api/v1/me/export', { method: 'POST', schema: exportRequestSchema });
}

export function fetchExports(signal?: AbortSignal) {
  return apiFetch('/api/v1/me/exports', { schema: exportsSchema, signal });
}

export function deleteAccount(input: { password: string } | { confirm_email: string }) {
  return apiFetch('/api/v1/me', { method: 'DELETE', body: input, schema: deletionSchema });
}

export function cancelDeletion() {
  return apiFetch('/api/v1/me/cancel-deletion', { method: 'POST', schema: emptySchema });
}
