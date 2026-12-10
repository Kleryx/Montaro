'use client';

import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { type RefObject, useEffect, useRef, useState } from 'react';

import { useMapConfig } from '@/features/map';
import { fetchTrail, type TrailDetail, trailKey } from '@/features/trail-page/api';

import { type CoverSize, renderTrailCover } from './coverRender';

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; src: string }
  | { kind: 'error'; unknown: boolean };

interface Props {
  /** The trail, when the page already has it; otherwise it is loaded by `slug`. */
  trail?: TrailDetail;
  slug: string;
  name: string;
  size?: CoverSize;
  className?: string;
}

/** True once the element is (nearly) on screen; always true where IntersectionObserver is missing. */
function useVisible(ref: RefObject<HTMLElement | null>): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return visible;
}

/**
 * The cover of a trail without photos (#750): a map with shaded relief, the trail in its marking
 * colour, the start and the highest point. It is always the real trail, never a generic image.
 * When it cannot be drawn, it says so instead of leaving an empty frame.
 */
export function TrailMapCover({ trail, slug, name, size = 'medium', className = '' }: Props) {
  const t = useTranslations('trail-card');
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const ref = useRef<HTMLDivElement>(null);
  const visible = useVisible(ref);
  const config = useMapConfig();
  const detail = useQuery({
    queryKey: trailKey(slug),
    queryFn: ({ signal }) => fetchTrail(slug, signal),
    enabled: visible && !trail,
    staleTime: 5 * 60_000,
  });
  const source = trail ?? detail.data;
  const mapConfig = config.data;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const failed = visible && ((detail.isError && !trail) || (config.isError && !mapConfig));

  useEffect(() => {
    if (!visible || !source || !mapConfig) return;
    let cancelled = false;
    setState({ kind: 'loading' });
    renderTrailCover(source, mapConfig, locale, size).then(
      (src) => {
        if (!cancelled) setState({ kind: 'ready', src });
      },
      (error: unknown) => {
        if (cancelled) return;
        setState({
          kind: 'error',
          unknown: error instanceof Error && error.name === 'NoGeometryError',
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [visible, source, mapConfig, locale, size, attempt]);

  const frame = `relative flex size-full items-center justify-center overflow-hidden bg-surface-muted ${className}`;

  if (failed || state.kind === 'error') {
    const unknown = !failed && state.kind === 'error' && state.unknown;
    return (
      <div ref={ref} className={frame} role={unknown ? undefined : 'alert'}>
        <p className="p-2 text-center text-xs text-text-muted">
          {unknown ? t('mapCover.unknown') : t('mapCover.error')}{' '}
          {unknown ? null : (
            <button
              type="button"
              className="min-h-11 min-w-11 underline focus-visible:outline-2 focus-visible:outline-offset-2"
              onClick={() => setAttempt((value) => value + 1)}
            >
              {t('mapCover.retry')}
            </button>
          )}
        </p>
      </div>
    );
  }
  if (state.kind === 'ready') {
    return (
      <div ref={ref} className={frame}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser */}
        <img
          src={state.src}
          alt={t('mapCover.alt', { name })}
          className="size-full object-cover"
        />
        {size === 'thumb' ? (
          // Too small for the text: a tiny mark, the full text on hover and for screen readers.
          <span
            title={t('mapCover.attribution')}
            className="absolute right-0 bottom-0 rounded-tl bg-white/80 px-0.5 text-[8px] leading-none text-black"
          >
            <span aria-hidden="true">©</span>
            <span className="sr-only">{t('mapCover.attribution')}</span>
          </span>
        ) : (
          <span className="absolute right-1 bottom-1 rounded bg-white/80 px-1 text-[9px] leading-tight text-black">
            {t('mapCover.attribution')}
          </span>
        )}
      </div>
    );
  }
  return (
    <div ref={ref} className={frame} role="status">
      <span className="sr-only">{t('mapCover.loading')}</span>
    </div>
  );
}
