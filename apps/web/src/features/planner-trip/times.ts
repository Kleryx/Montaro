import type { Trip } from '@/features/planner/types';

/** Both times are chosen, and the return is not after the departure: such a plan is not saved. */
export function returnBeforeDeparture(trip: Trip): boolean {
  return trip.departure !== '' && trip.return !== '' && trip.return <= trip.departure;
}
