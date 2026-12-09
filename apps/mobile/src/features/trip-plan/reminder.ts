/** The local notification 15 minutes before the expected return of an open plan. */
import * as Notifications from 'expo-notifications';

import { REMINDER_LEAD_MS, type TripPlan } from './api';

export interface ReminderTexts {
  title: string;
  body: string;
}

export const reminderId = (planId: string): string => `trip-plan-return-${planId}`;

/** When the reminder fires, or `null` when that moment has already passed. */
export function reminderAt(plan: TripPlan, now: number): Date | null {
  const at = Date.parse(plan.expected_return_at) - REMINDER_LEAD_MS;
  return Number.isNaN(at) || at <= now ? null : new Date(at);
}

/** Schedules (or moves) the reminder of every open plan and removes the others. Never asks for permission. */
export async function syncReminders(
  plans: TripPlan[],
  texts: ReminderTexts,
  now: number = Date.now(),
): Promise<void> {
  const permission = await Notifications.getPermissionsAsync();
  for (const plan of plans) {
    const id = reminderId(plan.id);
    const at = plan.status === 'active' ? reminderAt(plan, now) : null;
    if (at === null || !permission.granted) {
      await Notifications.cancelScheduledNotificationAsync(id);
      continue;
    }
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title: texts.title, body: texts.body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
  }
}
