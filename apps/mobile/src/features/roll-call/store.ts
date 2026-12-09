/**
 * Groups kept on the device so they can be opened without a connection: the list, each group
 * with its members and checkpoints, the roll calls taken here and the checkpoints already
 * announced. Nothing here is sent anywhere by itself.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { groupSchema, type Group, type RollCallRecord } from './schemas';

const GROUPS_KEY = 'montaro:roll-call:groups';
const CALLS_KEY = 'montaro:roll-call:calls';
const NOTIFIED_KEY = 'montaro:roll-call:notified';

async function readJson(key: string): Promise<unknown> {
  const raw = await AsyncStorage.getItem(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export async function loadGroups(): Promise<Group[]> {
  const raw = await readJson(GROUPS_KEY);
  if (!Array.isArray(raw)) return [];
  const groups: Group[] = [];
  for (const item of raw) {
    const parsed = groupSchema.safeParse(item);
    if (parsed.success) groups.push(parsed.data);
  }
  return groups;
}

export async function loadGroup(id: string): Promise<Group | null> {
  return (await loadGroups()).find((group) => group.id === id) ?? null;
}

/** Replaces the saved list with the one from the server (a group the user left disappears). */
export async function saveGroups(groups: Group[]): Promise<void> {
  await AsyncStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
}

export async function saveGroup(group: Group): Promise<void> {
  const groups = await loadGroups();
  const index = groups.findIndex((item) => item.id === group.id);
  if (index >= 0) groups[index] = group;
  else groups.push(group);
  await saveGroups(groups);
}

export async function removeGroup(id: string): Promise<void> {
  await saveGroups((await loadGroups()).filter((group) => group.id !== id));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/** The last roll call taken here at each checkpoint of a group, keyed by checkpoint id. */
export async function loadCalls(groupId: string): Promise<Record<string, RollCallRecord>> {
  const raw = await readJson(CALLS_KEY);
  const forGroup = isRecord(raw) ? raw[groupId] : null;
  const out: Record<string, RollCallRecord> = {};
  if (!isRecord(forGroup)) return out;
  for (const [checkpointId, value] of Object.entries(forGroup)) {
    if (
      isRecord(value) &&
      typeof value.takenAt === 'string' &&
      isStringArray(value.presentUserIds) &&
      isStringArray(value.absentUserIds)
    ) {
      out[checkpointId] = {
        checkpointId,
        takenAt: value.takenAt,
        presentUserIds: value.presentUserIds,
        absentUserIds: value.absentUserIds,
      };
    }
  }
  return out;
}

export async function saveCall(groupId: string, record: RollCallRecord): Promise<void> {
  const raw = await readJson(CALLS_KEY);
  const all: Record<string, unknown> = isRecord(raw) ? raw : {};
  const forGroup = isRecord(all[groupId]) ? (all[groupId] as Record<string, unknown>) : {};
  forGroup[record.checkpointId] = record;
  all[groupId] = forGroup;
  await AsyncStorage.setItem(CALLS_KEY, JSON.stringify(all));
}

export async function loadNotified(): Promise<Set<string>> {
  const raw = await readJson(NOTIFIED_KEY);
  return new Set(isStringArray(raw) ? raw : []);
}

export async function saveNotified(keys: Set<string>): Promise<void> {
  await AsyncStorage.setItem(NOTIFIED_KEY, JSON.stringify([...keys]));
}
