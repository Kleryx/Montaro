import type { ReactNode } from 'react';

import type { StoredPosition } from '../emergency/position';

/** Slot for sending the position by SMS; a later issue implements it. Renders nothing for now. */
export function SendSmsButton(_props: { position: StoredPosition | null }): ReactNode {
  return null;
}
