/** Slot for the activity journal button; filled in by its own issue. */
export function JournalButton({ activityId }: { activityId: string }) {
  return <div data-slot="activity-journal" data-activity-id={activityId} hidden />;
}
