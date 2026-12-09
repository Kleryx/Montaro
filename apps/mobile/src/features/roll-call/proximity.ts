/** A local notification when the phone gets within 100 m of a checkpoint, once per checkpoint. */
import * as Notifications from 'expo-notifications';

import { haversineM } from '../navigation/geometry';
import { loadNotified, saveNotified } from './store';
import type { Checkpoint } from './schemas';

export const PROXIMITY_M = 100;

export interface Fix {
  lon: number;
  lat: number;
}

/** The checkpoints within `PROXIMITY_M` of the position, nearest first. */
export function checkpointsInRange(
  fix: Fix,
  checkpoints: readonly Checkpoint[],
  radiusM: number = PROXIMITY_M,
): Checkpoint[] {
  return checkpoints
    .map((checkpoint) => ({
      checkpoint,
      distance: haversineM(fix.lon, fix.lat, checkpoint.lon, checkpoint.lat),
    }))
    .filter((entry) => entry.distance <= radiusM)
    .sort((a, b) => a.distance - b.distance)
    .map((entry) => entry.checkpoint);
}

export interface ProximityDeps {
  notify(checkpoint: Checkpoint): Promise<void>;
  load(): Promise<Set<string>>;
  save(keys: Set<string>): Promise<void>;
}

export class ProximityNotifier {
  private notified: Set<string> | null = null;

  constructor(
    private readonly groupId: string,
    private readonly deps: ProximityDeps,
  ) {}

  /** Handles one position; returns the checkpoints announced now (never one twice). */
  async handle(fix: Fix, checkpoints: readonly Checkpoint[]): Promise<Checkpoint[]> {
    const near = checkpointsInRange(fix, checkpoints);
    if (near.length === 0) return [];
    if (this.notified === null) this.notified = await this.deps.load();
    const known = this.notified;
    const fresh = near.filter((checkpoint) => !known.has(`${this.groupId}:${checkpoint.id}`));
    // Marked before sending, so a burst of positions cannot announce the same point twice.
    for (const checkpoint of fresh) known.add(`${this.groupId}:${checkpoint.id}`);
    if (fresh.length === 0) return [];
    await this.deps.save(known);
    const sent: Checkpoint[] = [];
    for (const checkpoint of fresh) {
      try {
        await this.deps.notify(checkpoint);
        sent.push(checkpoint);
      } catch {
        // Not shown: forget it, so the next position inside the radius tries again.
        known.delete(`${this.groupId}:${checkpoint.id}`);
        await this.deps.save(known);
      }
    }
    return sent;
  }
}

export function makeNotifier(groupId: string, title: (name: string) => string): ProximityNotifier {
  return new ProximityNotifier(groupId, {
    load: loadNotified,
    save: saveNotified,
    notify: async (checkpoint) => {
      await Notifications.scheduleNotificationAsync({
        content: { title: title(checkpoint.name), data: { groupId, checkpointId: checkpoint.id } },
        trigger: null,
      });
    },
  });
}

/** Whether the phone lets the app show notifications (it is never asked from here). */
export async function notificationsAllowed(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}
