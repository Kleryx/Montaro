import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PanResponder, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { Text } from '@/components/ui/Text';
import { usePreferences } from '@/providers/preferences';

const THUMB = 26;

/** The index of the stop closest to `value`. */
export function nearestStop(stops: readonly number[], value: number): number {
  let best = 0;
  for (let i = 1; i < stops.length; i += 1) {
    if (Math.abs((stops[i] ?? 0) - value) < Math.abs((stops[best] ?? 0) - value)) best = i;
  }
  return best;
}

/**
 * A slider over a list of stops, like the web's filters (#1354): one thumb (an upper limit) or two
 * (a range). The last stop means "this and more". It moves while dragged and reports the real
 * values (meters, seconds) once the finger lifts, so one gesture is one change.
 */
export function RangeSlider({
  label,
  stops,
  value,
  formatValue,
  onCommit,
}: {
  label: string;
  stops: readonly number[];
  /** One value (upper limit) or two (low, high). */
  value: number[];
  formatValue(value: number, openEnd: boolean): string;
  onCommit(value: number[]): void;
}): ReactNode {
  const { palette } = usePreferences();
  const last = stops.length - 1;
  const key = value.map((v) => nearestStop(stops, v)).join(',');
  const [draft, setDraft] = useState<number[]>(() => key.split(',').map(Number));
  const [width, setWidth] = useState(0);
  const live = useRef({ draft, width, start: 0 });
  live.current.draft = draft;
  live.current.width = width;
  const commit = useRef(onCommit);
  commit.current = onCommit;

  // A change from outside (reset) replaces the draft.
  useEffect(() => setDraft(key.split(',').map(Number)), [key]);

  const indexAt = (x: number): number =>
    Math.max(0, Math.min(last, Math.round((x / Math.max(live.current.width, 1)) * last)));

  const responders = useRef(
    [0, 1].map((thumb) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          const index = live.current.draft[thumb] ?? 0;
          live.current.start = (index / last) * live.current.width;
        },
        onPanResponderMove: (_event, gesture) => {
          const next = [...live.current.draft];
          let index = indexAt(live.current.start + gesture.dx);
          // Two thumbs never cross.
          if (next.length === 2) {
            index = thumb === 0 ? Math.min(index, next[1] ?? last) : Math.max(index, next[0] ?? 0);
          }
          if (next[thumb] !== index) {
            next[thumb] = index;
            live.current.draft = next;
            setDraft(next);
          }
        },
        onPanResponderRelease: () =>
          commit.current(live.current.draft.map((index) => stops[index] ?? 0)),
      }),
    ),
  ).current;

  const step = (thumb: number, delta: number): void => {
    const next = [...draft];
    const low = next.length === 2 && thumb === 1 ? (next[0] ?? 0) : 0;
    const high = next.length === 2 && thumb === 0 ? (next[1] ?? last) : last;
    next[thumb] = Math.max(low, Math.min(high, (next[thumb] ?? 0) + delta));
    setDraft(next);
    commit.current(next.map((index) => stops[index] ?? 0));
  };

  const text = (index: number): string => formatValue(stops[index] ?? 0, index === last);
  const shown =
    draft.length === 2 ? `${text(draft[0] ?? 0)} – ${text(draft[1] ?? last)}` : text(draft[0] ?? last);
  const x = (index: number): number => (index / last) * width;
  const from = draft.length === 2 ? x(draft[0] ?? 0) : 0;
  const to = x(draft[draft.length - 1] ?? last);

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
        <Text style={[styles.value, { color: palette['text-muted'] }]}>{shown}</Text>
      </View>
      <View
        style={styles.area}
        onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width - THUMB)}
      >
        <View style={[styles.track, { backgroundColor: palette.border }]} />
        <View style={[styles.range, { left: THUMB / 2 + from, width: Math.max(to - from, 0), backgroundColor: palette.brand }]} />
        {width > 0
          ? draft.map((index, thumb) => (
              <View
                key={thumb}
                {...responders[thumb]?.panHandlers}
                accessible
                accessibilityRole="adjustable"
                accessibilityLabel={label}
                accessibilityValue={{ text: text(index) }}
                accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                onAccessibilityAction={(event) =>
                  step(thumb, event.nativeEvent.actionName === 'increment' ? 1 : -1)
                }
                hitSlop={12}
                style={[
                  styles.thumb,
                  { left: x(index), borderColor: palette.brand, backgroundColor: palette.surface },
                ]}
              />
            ))
          : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Kept away from the right edge, where Android's back gesture starts.
  wrap: { gap: 4, paddingRight: 16 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  label: { fontSize: 15, fontWeight: '600' },
  value: { fontSize: 14 },
  area: { height: 44, justifyContent: 'center' },
  track: { position: 'absolute', left: THUMB / 2, right: THUMB / 2, height: 6, borderRadius: 3 },
  range: { position: 'absolute', height: 6, borderRadius: 3 },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 2.5,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
});
