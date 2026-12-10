'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type RefObject, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { getPathname } from '@/i18n/navigation';
import type { TrailDetail } from '@/features/trail-page/api';

import { CARD_HEIGHT_MM, CARD_WIDTH_MM, PRINT_CSS } from './print';
import { TrailCard } from './TrailCard';

const subscribe = () => () => undefined;
const browserOrigin = () => window.location.origin;
const serverOrigin = () => null;

const MM = 96 / 25.4;
const CARD_W = CARD_WIDTH_MM * MM;
const CARD_H = CARD_HEIGHT_MM * MM;
/** On screen the card is scaled to its box (never past this), on paper it keeps its real size. */
const MAX_SCALE = 1.6;
const SCALE_CSS =
  '@media print { .trail-card-box { width: auto !important; height: auto !important; } .trail-card-scale { transform: none !important; width: auto !important; height: auto !important; } }';

/** The scale that fits the card to the width of `ref`, following its size. */
function useFitScale(ref: RefObject<HTMLDivElement | null>): number {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => setScale(Math.min(MAX_SCALE, element.clientWidth / CARD_W));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return scale;
}

/** The card at its print size, with the print stylesheet; shared by the page and the dialog. */
export function TrailCardPreview({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-card');
  const locale = useLocale();
  const origin = useSyncExternalStore(subscribe, browserOrigin, serverOrigin);
  const [generatedAt, setGeneratedAt] = useState<Date | null>(null);
  useEffect(() => setGeneratedAt(new Date()), []);

  const path = getPathname({ href: `/trails/${encodeURIComponent(trail.slug)}`, locale });
  const trailUrl = origin ? `${origin}${path}` : null;

  const boxRef = useRef<HTMLDivElement>(null);
  const scale = useFitScale(boxRef);

  return (
    <div ref={boxRef} className="w-full">
      <style>{PRINT_CSS + SCALE_CSS}</style>
      {generatedAt ? (
        <div style={{ height: CARD_H * scale, width: CARD_W * scale }} className="trail-card-box mx-auto">
          <div
            className="trail-card-scale origin-top-left"
            style={{ transform: `scale(${scale})`, width: CARD_W, height: CARD_H }}
          >
            <TrailCard trail={trail} trailUrl={trailUrl} generatedAt={generatedAt} />
          </div>
        </div>
      ) : (
        <p role="status" className="text-text-muted">
          {t('loading')}
        </p>
      )}
    </div>
  );
}
