import type { ReactNode } from 'react';

export interface ReadinessGateProps {
  trail: string | null;
  plan: string | null;
  children: ReactNode;
}

/** Slot: checks that maps and data are ready before the start. It lets the start button through until a later issue fills it. */
export function ReadinessGate({ children }: ReadinessGateProps): ReactNode {
  return children;
}
