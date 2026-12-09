import type { ReactNode } from 'react';

/**
 * Slot for sharing a trail or plan with offline data. Another issue builds it; until then it
 * renders nothing, so no control suggests a feature that does not exist.
 */
export function ShareOfflineButton(_props: { kind: 'trail' | 'plan'; id: string }): ReactNode {
  return null;
}
