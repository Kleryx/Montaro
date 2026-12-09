'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import './landing.css';
import { SLIDES } from './photos';
import { MountainRidge } from './MountainRidge';

/** How long one photo stays before the next one fades in. */
const INTERVAL_MS = 6000;

function PauseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
      <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
    </svg>
  );
}

/**
 * The hero of the landing page (#660): the full width of the window, under the transparent header,
 * with Romanian mountain photos that fade into each other every 6 seconds. Under it, in the middle,
 * a Pause/Play button and one dot per photo; the author and licence of the current photo sit in the
 * corner. With `prefers-reduced-motion` the photos do not change by themselves.
 */
export function HeroCarousel({
  children,
  background,
}: {
  children: ReactNode;
  /** Decoration between the photos and the content, e.g. the trail line (#685). */
  background?: ReactNode;
}) {
  const t = useTranslations('landing');
  const ref = useRef<HTMLElement>(null);
  const [creditOpen, setCreditOpen] = useState(false);
  const creditId = useId();
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const total = SLIDES.length;

  // Autoplay only once we know the visitor does not ask for reduced motion.
  useEffect(() => {
    setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  // `index` is a dependency so that choosing a photo by hand restarts the full interval.
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % total), INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [playing, index, total]);

  // `100vw` counts the vertical scrollbar; the hero takes the width of the page without it.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const fit = () =>
      element.style.setProperty('--landing-vw', `${document.documentElement.clientWidth}px`);
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const current = SLIDES[index] ?? SLIDES[0]!;

  return (
    <section
      ref={ref}
      id="landing-hero"
      aria-labelledby="landing-title"
      style={{
        width: 'var(--landing-vw, 100vw)',
        marginLeft: 'calc(50% - var(--landing-vw, 100vw) / 2)',
      }}
      className="relative isolate -mt-20 flex min-h-[max(560px,60svh)] flex-col items-center justify-center overflow-hidden px-5 pt-24 pb-40 text-center text-white md:min-h-[max(600px,70svh)]"
    >
      <div
        role="group"
        aria-roledescription="carousel"
        aria-label={t('hero.carousel')}
        className="absolute inset-0 -z-20"
      >
        <div aria-live={playing ? 'off' : 'polite'} className="h-full w-full">
          {SLIDES.map((photo, i) => (
            <div
              key={photo.key}
              role="group"
              aria-roledescription="slide"
              aria-label={t('hero.slide', {
                n: i + 1,
                total,
                name: t(`photos.${photo.key}`),
              })}
              aria-hidden={i !== index}
              className={`absolute inset-0 transition-opacity duration-1000 ease-in-out motion-reduce:transition-none ${
                i === index ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a local copy of a Commons file */}
              <img
                src={photo.src}
                width={photo.width}
                height={photo.height}
                alt={
                  photo.key === 'ceahlau'
                    ? t('photos.heroAlt')
                    : t('photos.alt', { name: t(`photos.${photo.key}`) })
                }
                fetchPriority={i === 0 ? 'high' : 'low'}
                loading={i === 0 ? 'eager' : 'lazy'}
                className="h-full w-full object-cover"
              />
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[rgba(10,18,14,0.45)]" />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 -z-10 h-32 bg-gradient-to-b from-[rgba(10,18,14,0.55)] to-transparent"
      />

      {background}

      <MountainRidge className="absolute inset-x-0 -bottom-1 h-20 transform-gpu md:h-32" />

      {children}

      <div className="absolute inset-x-0 bottom-20 flex md:bottom-28 items-center justify-center gap-1">
        <button
          type="button"
          onClick={() => setPlaying((value) => !value)}
          aria-label={playing ? t('hero.pause') : t('hero.play')}
          className="flex size-11 items-center justify-center rounded-full text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <div role="group" aria-label={t('hero.slides')} className="flex">
          {SLIDES.map((photo, i) => (
            <button
              key={photo.key}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={t('hero.slide', { n: i + 1, total, name: t(`photos.${photo.key}`) })}
              aria-current={i === index ? 'true' : undefined}
              className="group flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-white"
            >
              <span
                aria-hidden="true"
                className={`block size-2.5 rounded-full transition-colors motion-reduce:transition-none ${
                  i === index ? 'bg-white' : 'bg-white/45 group-hover:bg-white/75'
                }`}
              />
            </button>
          ))}
        </div>
      </div>

      {/* The photo credit the licence asks for, kept out of sight behind a small "i". */}
      <div className="absolute right-3 bottom-[4.25rem] flex flex-col items-end gap-2 md:right-5 md:bottom-[7.25rem]">
        {creditOpen ? (
          <p
            id={creditId}
            className="max-w-72 rounded-xl bg-black/60 px-3 py-2 text-right text-[11px] leading-snug text-white backdrop-blur"
          >
            {t(`photos.${current.key}`)} · {t('photos.credit', { author: current.author })}{' '}
            <a href={current.licenseUrl} rel="license noreferrer" className="underline">
              {current.license}
            </a>
            {', '}
            <a href={current.page} rel="noreferrer" className="underline">
              Wikimedia Commons
            </a>
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => setCreditOpen((value) => !value)}
          aria-expanded={creditOpen}
          aria-controls={creditId}
          aria-label={t('photos.about')}
          className="flex size-8 items-center justify-center rounded-full text-white/70 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5M12 8h.01" />
          </svg>
        </button>
      </div>
    </section>
  );
}
