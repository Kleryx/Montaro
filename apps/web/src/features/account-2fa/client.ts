import { apiFetch } from '@/lib/api';

import { emptySchema, recoveryCodesSchema, setupSchema } from './schemas';

export function startSetup() {
  return apiFetch('/api/v1/me/2fa/setup', { method: 'POST', schema: setupSchema });
}

export function enable(code: string) {
  return apiFetch('/api/v1/me/2fa/enable', {
    method: 'POST',
    body: { code },
    schema: recoveryCodesSchema,
  });
}

export function disable(
  input: { password: string; code: string } | { confirm_email: string; code: string },
) {
  return apiFetch('/api/v1/me/2fa/disable', { method: 'POST', body: input, schema: emptySchema });
}
