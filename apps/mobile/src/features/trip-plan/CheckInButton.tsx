import type { ReactNode } from 'react';

export interface CheckInButtonProps {
  /** Plan being navigated, when there is one. */
  planId: string | null;
  trailId: string | null;
}

/** Slot: "I arrived" check-in for the trip plan. Shown in the summary at the end; a later issue fills it. */
export function CheckInButton(props: CheckInButtonProps): ReactNode {
  void props;
  return null;
}
