import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'montaro:voice-guidance';

export const VOICE_MODES = ['voiceAndHaptics', 'hapticsOnly', 'off'] as const;
export type VoiceMode = (typeof VOICE_MODES)[number];

export interface VoicePrefs {
  mode: VoiceMode;
  /** Announce the distance covered and left at every kilometre. */
  kilometres: boolean;
}

export const DEFAULT_VOICE_PREFS: VoicePrefs = { mode: 'voiceAndHaptics', kilometres: false };

/** Kept on the phone, so it works without a connection. */
export async function loadVoicePrefs(): Promise<VoicePrefs> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return DEFAULT_VOICE_PREFS;
    const data = JSON.parse(raw) as { mode?: unknown; kilometres?: unknown };
    return {
      mode: VOICE_MODES.find((m) => m === data.mode) ?? DEFAULT_VOICE_PREFS.mode,
      kilometres: data.kilometres === true,
    };
  } catch {
    return DEFAULT_VOICE_PREFS;
  }
}

export async function saveVoicePrefs(prefs: VoicePrefs): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(prefs));
}
