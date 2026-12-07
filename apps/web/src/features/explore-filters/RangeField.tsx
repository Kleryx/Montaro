'use client';

import { Slider } from '@montaro/ui';
import { useEffect, useRef, useState } from 'react';

export const COMMIT_DELAY_MS = 250;

/**
 * A slider that keeps its position while it is dragged and writes to the URL once it rests,
 * so one gesture is one change, not one per step.
 */
export function RangeField({
  label,
  value,
  min,
  max,
  step,
  formatValue,
  onCommit,
}: {
  label: string;
  value: number[];
  min: number;
  max: number;
  step: number;
  formatValue: (value: number) => string;
  onCommit: (value: number[]) => void;
}) {
  const [draft, setDraft] = useState(value);
  const dirty = useRef(false);
  const commit = useRef(onCommit);
  commit.current = onCommit;

  // A change that came from outside (reset, a new URL) replaces the draft.
  const key = value.join(',');
  useEffect(() => {
    dirty.current = false;
    setDraft(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `value`
  }, [key]);

  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(() => {
      dirty.current = false;
      commit.current(draft);
    }, COMMIT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  return (
    <Slider
      label={label}
      min={min}
      max={max}
      step={step}
      value={draft}
      formatValue={formatValue}
      onValueChange={(next) => {
        dirty.current = true;
        setDraft(next);
      }}
    />
  );
}
