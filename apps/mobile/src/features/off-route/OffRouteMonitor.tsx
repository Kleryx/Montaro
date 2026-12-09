import type { ReactNode } from 'react';

export interface OffRouteMonitorProps {
  /** Distance from the position to the route in metres; `null` before the first position. */
  offsetM: number | null;
  /** Distance along the route in metres; `null` before the first position. */
  alongM: number | null;
}

/** Slot: warns when the user leaves the route. Rendered while navigating; a later issue fills it. */
export function OffRouteMonitor(props: OffRouteMonitorProps): ReactNode {
  void props;
  return null;
}
