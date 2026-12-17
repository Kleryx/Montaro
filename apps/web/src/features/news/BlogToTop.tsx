'use client';

import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';

import { newsText } from './messages';

/** Show the button after about a screen and a half of scrolling (same rule as the global one). */
const SHOW_AFTER_SCREENS = 1.5;

/**
 * "Back to top" button of the blog page (#1464): in the bottom-right corner, black, with a green
 * arrow on hover. It replaces the global button on this page only (the style below hides the
 * global one while this page is mounted); other pages keep the global button unchanged.
 */
export function BlogToTop() {
  const locale = useLocale();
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

  const label = newsText(locale, 'backToTop');

  const goTop = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <>
      <style>{'[data-testid="back-to-top"]:not([data-blog-top]){display:none!important}'}</style>
      {visible ? (
        <button
          type="button"
          onClick={goTop}
          aria-label={label}
          title={label}
          data-testid="back-to-top"
          data-blog-top=""
          className="group mt-press fixed right-4 bottom-[calc(16px+env(safe-area-inset-bottom))] z-40 inline-flex size-11 items-center justify-center rounded-full border border-border bg-surface text-text shadow-lg hover:border-black hover:bg-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus print:hidden"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5 group-hover:text-[#22c55e]"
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
      ) : null}
    </>
  );
}
