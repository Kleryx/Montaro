'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

/** Show the button after about a screen and a half of scrolling. */
const SHOW_AFTER_SCREENS = 1.5;

/**
 * Small round "back to top" button, global in the app. It appears after the user scrolled about a
 * screen and a half and jumps to the top; with `prefers-reduced-motion` the jump is instant.
 * It sits on the right, above the feedback button (same column, no overlap).
 */
export function BackToTop() {
  const t = useTranslations('common');
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => setVisible(window.scrollY > window.innerHeight * SHOW_AFTER_SCREENS);
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  if (!visible) return null;

  const goTop = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <button
      type="button"
      onClick={goTop}
      aria-label={t('backToTop')}
      title={t('backToTop')}
      data-testid="back-to-top"
      className="mt-press fixed right-4 bottom-[calc(164px+env(safe-area-inset-bottom))] z-40 inline-flex size-11 items-center justify-center rounded-full border border-border bg-surface text-text shadow-lg hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus print:hidden"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 19V5" />
        <path d="m5 12 7-7 7 7" />
      </svg>
    </button>
  );
}
