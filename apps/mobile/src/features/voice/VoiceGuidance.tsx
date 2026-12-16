import { TOUCH_TARGET } from '@montaro/tokens';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Vibration, View } from 'react-native';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import type { Route } from '../navigation/geometry';
import { usePreferences } from '@/providers/preferences';

import { advance, INITIAL_GUIDANCE_STATE, type GuidanceEvent, type GuidanceState } from './announcements';
import { decisionPoints, type MarkingSpan, type RouteMarking } from './decisionPoints';
import {
  DEFAULT_VOICE_PREFS,
  loadVoicePrefs,
  saveVoicePrefs,
  VOICE_MODES,
  type VoiceMode,
  type VoicePrefs,
} from './settings';

export interface VoiceGuidanceProps {
  remainingM: number | null;
  alongM: number | null;
  /**
   * The route, when the screen passes it: the decision points are computed from it. Without it,
   * only the kilometre messages are possible.
   */
  route?: Route | null;
  /** The marked trail used along the route, when known; without it, only turns are announced. */
  markingSpans?: readonly MarkingSpan[];
}

/** Left = 2 short pulses, right = 3 short pulses. */
const PULSES = { left: 2, right: 3 } as const;
const PULSE_MS = 120;
const PULSE_GAP_MS = 250;

const SPEECH_LANGUAGE = { ro: 'ro-RO', en: 'en-US' } as const;

function markingKey(m: RouteMarking): string | null {
  if (m.shape === 'unknown' && m.color === 'unknown') return null;
  return `${m.shape}.${m.color}`;
}

/**
 * Spoken guidance and vibrations 100 m before a decision point. The voice is the one of the
 * phone (no online service), so it works offline.
 */
export function VoiceGuidance({ remainingM, alongM, route = null, markingSpans }: VoiceGuidanceProps): ReactNode {
  const t = useTranslations('mobile-voice');
  const { palette, locale } = usePreferences();
  const [prefs, setPrefs] = useState<VoicePrefs>(DEFAULT_VOICE_PREFS);
  const [loaded, setLoaded] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [speechFailed, setSpeechFailed] = useState(false);
  const [lastMessage, setLastMessage] = useState<string | null>(null);

  const stateRef = useRef<GuidanceState>(INITIAL_GUIDANCE_STATE);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const remainingRef = useRef(remainingM);
  remainingRef.current = remainingM;

  const points = useMemo(
    () => (route === null ? [] : decisionPoints(route, markingSpans ?? [])),
    [route, markingSpans],
  );

  useEffect(() => {
    let cancelled = false;
    void loadVoicePrefs().then((value) => {
      if (cancelled) return;
      setPrefs(value);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () => () => {
      for (const id of timers.current) clearTimeout(id);
      timers.current = [];
      void Speech.stop();
    },
    [],
  );

  const pulse = useCallback((count: number): void => {
    for (let i = 0; i < count; i += 1) {
      timers.current.push(setTimeout(() => Vibration.vibrate(PULSE_MS), i * PULSE_GAP_MS));
    }
  }, []);

  const messageFor = useCallback(
    (event: GuidanceEvent): string | null => {
      if (event.kind === 'kilometre') {
        const left = remainingRef.current;
        if (left === null) return null;
        const value = Math.round((left / 1000) * 10) / 10;
        return t('km', { n: event.km, m: t('units.km', { value }) });
      }
      const { point } = event;
      if (point.kind === 'turn') return t(point.direction === 'left' ? 'turn.left' : 'turn.right');
      const key = markingKey(point.marking);
      return key === null ? null : t('continue', { marking: t(`marking.${key}`) });
    },
    [t],
  );

  useEffect(() => {
    if (!loaded || alongM === null) return;
    const result = advance(stateRef.current, points, alongM);
    stateRef.current = result.state;
    if (prefs.mode === 'off') return;
    for (const event of result.events) {
      if (event.kind === 'kilometre' && !prefs.kilometres) continue;
      const text = messageFor(event);
      if (text === null) continue;
      setLastMessage(text);
      if (event.kind === 'point' && event.point.kind === 'turn') pulse(PULSES[event.point.direction]);
      if (prefs.mode === 'voiceAndHaptics') {
        Speech.speak(text, {
          language: SPEECH_LANGUAGE[locale],
          onError: () => setSpeechFailed(true),
          onStart: () => setSpeechFailed(false),
        });
      }
    }
  }, [alongM, loaded, points, prefs.mode, prefs.kilometres, locale, messageFor, pulse]);

  const update = (patch: Partial<VoicePrefs>): void => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setSaveFailed(false);
    saveVoicePrefs(next).catch(() => setSaveFailed(true));
  };

  const textColor = { color: palette.text };
  const mutedColor = { color: palette['text-muted'] };
  const errorColor = { color: palette['critical-text'] };

  return (
    <View style={styles.wrap}>
      <Text accessibilityRole="header" style={[styles.title, textColor]}>
        {t('title')}
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={t('mode.label')} style={styles.modes}>
        {VOICE_MODES.map((mode: VoiceMode) => {
          const selected = prefs.mode === mode;
          return (
            <Pressable
              key={mode}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={t(`mode.${mode}`)}
              onPress={() => update({ mode })}
              style={[
                styles.chip,
                {
                  borderColor: palette['border-strong'],
                  backgroundColor: selected ? palette['surface-muted'] : palette.bg,
                  borderWidth: selected ? 3 : 1,
                },
              ]}
            >
              <Text style={[styles.chipText, textColor]}>
                {selected ? '✓ ' : ''}
                {t(`mode.${mode}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {prefs.mode !== 'off' ? (
        <View style={styles.row}>
          <Text style={[styles.label, textColor]}>{t('kilometres.label')}</Text>
          <Switch
            value={prefs.kilometres}
            onValueChange={(kilometres) => update({ kilometres })}
            accessibilityLabel={t('kilometres.label')}
            style={styles.switch}
          />
        </View>
      ) : (
        <Text style={[styles.hint, mutedColor]}>{t('off')}</Text>
      )}
      {prefs.mode !== 'off' && lastMessage !== null ? (
        <Text accessibilityLiveRegion="polite" style={[styles.body, textColor]}>
          {t('last', { message: lastMessage })}
        </Text>
      ) : null}
      {saveFailed ? (
        <Text accessibilityRole="alert" style={[styles.hint, errorColor]}>
          {t('errors.saveFailed')}
        </Text>
      ) : null}
      {speechFailed ? (
        <Text accessibilityRole="alert" style={[styles.hint, errorColor]}>
          {t('errors.speechFailed')}
        </Text>
      ) : null}
      <Text style={[styles.hint, mutedColor]}>{t('disclaimer')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  title: { fontSize: 18, fontWeight: '700' },
  modes: { gap: 8 },
  body: { fontSize: 16 },
  hint: { fontSize: 14 },
  label: { fontSize: 16, flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: TOUCH_TARGET },
  switch: { minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET },
  chip: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    paddingHorizontal: 14,
    borderRadius: 8,
    justifyContent: 'center',
  },
  chipText: { fontSize: 16, fontWeight: '600' },
});
