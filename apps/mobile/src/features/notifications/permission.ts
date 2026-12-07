import * as Notifications from 'expo-notifications';

import { markOffered, wasOffered } from './registration';

/**
 * The only moments the app asks for the notification permission: after the user saves their
 * first trail, and when they confirm a trip plan. Never at start-up.
 */
export const PERMISSION_CONTEXTS = ['first_saved_trail', 'trip_plan_confirmed'] as const;
export type PermissionContext = (typeof PERMISSION_CONTEXTS)[number];

/**
 * Whether to show our question in this context: only while the phone has not been asked yet,
 * and at most once per context (a "Not now" is respected). A refusal in the phone's settings is
 * never asked again.
 */
export async function shouldOfferPermission(context: PermissionContext): Promise<boolean> {
  if (!PERMISSION_CONTEXTS.includes(context)) return false;
  const permission = await Notifications.getPermissionsAsync();
  if (permission.granted || permission.status !== 'undetermined' || !permission.canAskAgain) {
    return false;
  }
  return !(await wasOffered(context));
}

/** Shows the phone's own permission dialog; returns whether notifications are allowed. */
export async function requestPermission(context: PermissionContext): Promise<boolean> {
  if (!PERMISSION_CONTEXTS.includes(context)) return false;
  await markOffered(context);
  const result = await Notifications.requestPermissionsAsync();
  return result.granted;
}

export async function declineOffer(context: PermissionContext): Promise<void> {
  await markOffered(context);
}
