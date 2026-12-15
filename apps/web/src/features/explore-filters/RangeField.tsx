'use client';

import { Slider } from '@montaro/ui';
import { useEffect, useRef, useState } from 'react';

export const COMMIT_DELAY_MS = 250;

/** The index of the stop closest to `value`. */
function nearestStop(stops: readonly number[], value: number): number {
  let best = 0;
  for (let i = 1; i < stops.length; i += 1) {
    if (Math.abs((stops[i] ?? 0) - value) < Math.abs((stops[best] ?? 0) - value)) best = i;
  }
  return best;
}

/**
 * A slider over a list of stops, open at the end (#1174): the last stop means "this and more"
 * (`openEnd` is true for it in `formatValue`). It keeps its position while it is dragged and
 * writes to the URL once it rests, so one gesture is one change, not one per step. The values it
 * reads and writes are the real ones (meters, seconds), not the positions.
 */
export function RangeField({
  label,
  value,
  stops,
  formatValue,
  onCommit,
}: {
  label: string;
  value: number[];
  stops: readonly number[];
  formatValue: (value: number, openEnd: boolean) => string;
  onCommit: (value: number[]) => void;
}) {
  const last = stops.length - 1;
  const indexes = value.map((v) => nearestStop(stops, v));
  const [draft, setDraft] = useState(indexes);
  const dirty = useRef(false);
  const commit = useRef(onCommit);
  commit.current = onCommit;

  // A change that came from outside (reset, a new URL) replaces the draft.
  const key = indexes.join(',');
  useEffect(() => {
    dirty.current = false;
    setDraft(indexes);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `indexes`
  }, [key]);

  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(() => {
      dirty.current = false;
      commit.current(draft.map((i) => stops[i] ?? 0));
    }, COMMIT_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new draft starts the timer
  }, [draft]);

  return (
    <Slider
      label={label}
      min={0}
      max={last}
      step={1}
      value={draft}
      formatValue={(index) => formatValue(stops[index] ?? 0, index === last)}
      onValueChange={(next) => {
        dirty.current = true;
        setDraft(next);
      }}
    />
  );
}
