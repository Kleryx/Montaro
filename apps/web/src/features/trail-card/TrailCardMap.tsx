'use client';

import { Button } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

import { useMapConfig } from '@/features/map';
import { createPrintRenderer, PrintRenderError, type PrintRenderer } from '@/features/map-print/render';
import { mmToCssPx, PRINT_PIXEL_RATIO } from '@/features/map-print/scale';
import { printStyle } from '@/features/map-print/style';
import type { TrailDetail } from '@/features/trail-page/api';

import { fitView, trailBounds } from './geo';

/** The map area on the card, in millimetres (the left half of the body of the A6 card). */
export const CARD_MAP_WIDTH_MM = 66;
export const CARD_MAP_HEIGHT_MM = 48;

type MapState =
  | { kind: 'loading' }
  | { kind: 'ready'; src: string }
  | { kind: 'error'; code: 'noWebgl' | 'tiles' | 'generic' | 'noGeometry' };

function errorCode(error: unknown): 'noWebgl' | 'tiles' | 'generic' {
  if (error instanceof PrintRenderError) {
    if (error.code === 'no-webgl') return 'noWebgl';
    if (error.code === 'tiles') return 'tiles';
  }
  return 'generic';
}

/**
 * A static image of the map of the area with the trail drawn on it, made in the browser from our
 * own style (the "sun" theme, built for paper). When it cannot be made, the card says so instead
 * of showing an empty frame.
 */
export function TrailCardMap({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-card');
  const locale = useLocale();
  const config = useMapConfig();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<MapState>({ kind: 'loading' });
  const parts = useMemo(() => trail.geometry?.coordinates ?? [], [trail.geometry]);
  const bounds = useMemo(() => trailBounds(trail), [trail]);
  const mapConfig = config.data;

  useEffect(() => {
    if (!mapConfig) return;
    if (!bounds) {
      setState({ kind: 'error', code: 'noGeometry' });
      return;
    }
    let cancelled = false;
    setState({ kind: 'loading' });
    const width = Math.round(mmToCssPx(CARD_MAP_WIDTH_MM));
    const height = Math.round(mmToCssPx(CARD_MAP_HEIGHT_MM));
    const view = fitView(bounds, width, height, 14);
    void (async () => {
      let renderer: PrintRenderer | null = null;
      try {
        renderer = await createPrintRenderer({
          style: printStyle(mapConfig, locale === 'en' ? 'en' : 'ro', parts),
          width,
          height,
          pixelRatio: PRINT_PIXEL_RATIO,
          center: view.center,
          zoom: view.zoom,
        });
        const src = await renderer.capture(view.center, view.zoom);
        if (!cancelled) setState({ kind: 'ready', src });
      } catch (error) {
        if (!cancelled) setState({ kind: 'error', code: errorCode(error) });
      } finally {
        renderer?.destroy();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mapConfig, bounds, parts, locale, attempt]);

  const frame =
    'flex h-full min-h-0 w-full items-center justify-center overflow-hidden border border-black';

  if (config.isError && !mapConfig) {
    return (
      <div className={frame} role="alert">
        <p className="p-[1mm] text-center">{t('map.error.generic')}</p>
      </div>
    );
  }
  if (state.kind === 'ready') {
    return (
      <figure className="m-0 h-full min-h-0 w-full">
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser */}
        <img
          src={state.src}
          alt={t('map.alt', { name: trail.name })}
          className="h-full w-full border border-black object-cover"
        />
      </figure>
    );
  }
  if (state.kind === 'error') {
    return (
      <div className={frame} role="alert">
        <p className="p-[1mm] text-center">
          {t(`map.error.${state.code}`)}{' '}
          {state.code === 'noGeometry' ? null : (
            <Button
              variant="secondary"
              onClick={() => setAttempt((value) => value + 1)}
              className="trail-card-retry"
            >
              {t('map.retry')}
            </Button>
          )}
        </p>
      </div>
    );
  }
  return (
    <div className={frame} role="status">
      <p className="p-[1mm] text-center">{t('map.loading')}</p>
    </div>
  );
}
