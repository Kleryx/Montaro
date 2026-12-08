'use client';

import { type RefObject, useEffect, useState } from 'react';

/** Lists longer than this render only the cards that are on screen. */
export const VIRTUALIZE_OVER = 50;
const OVERSCAN = 4;
const FALLBACK_VIEWPORT = 800;

function scrollParent(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    const overflow = getComputedStyle(parent).overflowY;
    if (overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay') return parent;
  }
  return null;
}

/**
 * The range of rows to render for a list of `count` rows of `rowHeight` px inside a scrolling
 * ancestor. With `enabled` false, every row is in the range.
 */
export function useWindow(
  listRef: RefObject<HTMLElement | null>,
  count: number,
  rowHeight: number,
  enabled: boolean,
): { start: number; end: number } {
  const [view, setView] = useState({ top: 0, height: FALLBACK_VIEWPORT });

  useEffect(() => {
    const list = listRef.current;
    if (!enabled || !list) return;
    const parent = scrollParent(list);
    const measure = () => {
      if (!parent) {
        const top = -list.getBoundingClientRect().top;
        setView({ top, height: window.innerHeight || FALLBACK_VIEWPORT });
        return;
      }
      const offset = list.getBoundingClientRect().top - parent.getBoundingClientRect().top;
      setView({ top: -offset, height: parent.clientHeight || FALLBACK_VIEWPORT });
    };
    measure();
    const target: HTMLElement | Window = parent ?? window;
    target.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      target.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [listRef, enabled, count]);

  if (!enabled) return { start: 0, end: count };
  const first = Math.floor(view.top / rowHeight) - OVERSCAN;
  const last = Math.ceil((view.top + view.height) / rowHeight) + OVERSCAN;
  return { start: Math.max(0, first), end: Math.min(count, Math.max(last, 0)) };
}
