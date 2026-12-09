'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';

/**
 * Fade and a slight rise when a section scrolls into view, once (#680). The server renders the
 * content visible, so nothing depends on JavaScript to be readable; only blocks that start below
 * the fold are hidden after mount and shown on arrival. With `prefers-reduced-motion` they are
 * never hidden.
 */
export function Reveal({
  children,
  className = '',
  as: Tag = 'div',
  labelledBy,
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'li';
  labelledBy?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const [state, setState] = useState<'visible' | 'hidden' | 'shown'>('visible');

  useEffect(() => {
    const element = ref.current;
    if (!element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (element.getBoundingClientRect().top < window.innerHeight) return;
    setState('hidden');
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setState('shown');
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -10% 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const motion =
    state === 'hidden'
      ? 'translate-y-6 opacity-0'
      : state === 'shown'
        ? 'translate-y-0 opacity-100 transition duration-700 ease-out motion-reduce:transition-none'
        : '';
  const Component = Tag as 'div';
  return (
    <Component
      ref={ref as React.RefObject<HTMLDivElement>}
      aria-labelledby={labelledBy}
      className={`${className} ${motion}`}>
      {children}
    </Component>
  );
}
