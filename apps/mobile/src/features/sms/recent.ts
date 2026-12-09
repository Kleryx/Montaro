import AsyncStorage from '@react-native-async-storage/async-storage';

export const RECENT_NUMBERS_KEY = 'montaro_sms_recent_numbers';
export const MAX_RECENT = 3;

/** Puts the number first, drops duplicates and keeps only the last 3. */
export function addRecent(list: string[], number: string): string[] {
  return [number, ...list.filter((item) => item !== number)].slice(0, MAX_RECENT);
}

/** Last numbers used, kept only on the device. */
export async function readRecent(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(RECENT_NUMBERS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string').slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export async function saveRecent(list: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(RECENT_NUMBERS_KEY, JSON.stringify(list));
  } catch {
    // Not being able to remember the number does not stop the SMS.
  }
}
