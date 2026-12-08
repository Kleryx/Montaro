/** Slot for the personal records of an activity; filled in by its own issue. */
export function RecordsSection({ activityId }: { activityId: string }) {
  return <div data-slot="personal-records" data-activity-id={activityId} hidden />;
}
