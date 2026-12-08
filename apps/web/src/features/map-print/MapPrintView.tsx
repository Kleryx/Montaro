'use client';

import type { MarkingLocale } from '@montaro/geo';
import { Button, Callout, SegmentedControl } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { useMapConfig } from '@/features/map';
import type { TrailDetail } from '@/features/trail-page/api';

import { formatScale, pdfContent } from './content';
import { planPages } from './pages';
import { createPrintRenderer, PrintRenderError, type PrintRenderer } from './render';
import {
  ORIENTATIONS,
  type Orientation,
  pageLayout,
  PRINT_PIXEL_RATIO,
  PRINT_SCALES,
  type PrintScale,
} from './scale';
import { printStyle } from './style';

type Status =
  | { kind: 'idle' }
  | { kind: 'preparing' }
  | { kind: 'working'; page: number; total: number }
  | { kind: 'done' }
  | { kind: 'error'; code: 'generic' | 'noWebgl' | 'tiles' };

function errorCode(error: unknown): 'generic' | 'noWebgl' | 'tiles' {
  if (error instanceof PrintRenderError) {
    if (error.code === 'no-webgl') return 'noWebgl';
    if (error.code === 'tiles') return 'tiles';
  }
  return 'generic';
}

/** Choices, page count and the "Download PDF" button; the PDF is made in the browser. */
export function MapPrintView({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('map-print');
  const format = useFormatter();
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const config = useMapConfig();
  const [orientation, setOrientation] = useState<Orientation>('portrait');
  const [scale, setScale] = useState<PrintScale>(25_000);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  const parts = useMemo(() => trail.geometry?.coordinates ?? [], [trail.geometry]);
  const plan = useMemo(() => planPages(parts, scale, orientation), [parts, scale, orientation]);
  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    format.number(value, options);
  const busy = status.kind === 'preparing' || status.kind === 'working';

  const download = async () => {
    if (plan.kind !== 'ok' || !config.data) return;
    const mapConfig = config.data;
    setStatus({ kind: 'preparing' });
    let renderer: PrintRenderer | null = null;
    try {
      // jsPDF and the fonts are loaded only when a PDF is made.
      const [{ buildPrintPdf }, fonts] = await Promise.all([
        import('./pdf'),
        import('./fonts').then(({ loadPdfFonts }) => loadPdfFonts()),
      ]);
      const layout = pageLayout(orientation);
      const total = plan.pages.length;
      const first = plan.pages[0];
      if (!first) throw new Error('No page');
      renderer = await createPrintRenderer({
        style: printStyle(mapConfig, locale, parts),
        width: layout.mapPx.width,
        height: layout.mapPx.height,
        pixelRatio: PRINT_PIXEL_RATIO,
        center: first.center,
        zoom: plan.zoom,
      });
      const images: string[] = [];
      for (const [index, page] of plan.pages.entries()) {
        setStatus({ kind: 'working', page: index + 1, total });
        images.push(await renderer.capture(page.center, plan.zoom));
      }
      const content = pdfContent({
        trail,
        scale,
        mapAttribution: mapConfig.attribution,
        locale: locale as MarkingLocale,
        t: (key, values) => t(key, values),
        formatNumber: number,
        formatDate: (date) => format.dateTime(date, { dateStyle: 'long' }),
        generatedAt: new Date(),
      });
      const doc = buildPrintPdf({ orientation, scale, content, fonts, images });
      doc.save(`montaro-${trail.slug}-1-${scale}-${orientation}.pdf`);
      setStatus({ kind: 'done' });
    } catch (error) {
      setStatus({ kind: 'error', code: errorCode(error) });
    } finally {
      renderer?.destroy();
    }
  };

  let planMessage = null;
  if (plan.kind === 'no-geometry') {
    planMessage = <Callout variant="warning" title={t('noGeometry')} />;
  } else if (plan.kind === 'too-long') {
    planMessage = (
      <Callout
        variant="warning"
        title={scale === 25_000 ? t('tooLong.smaller') : t('tooLong.final')}
      />
    );
  } else {
    planMessage = (
      <p>
        {t('pages', { count: plan.pages.length })}
        {plan.pages.length > 1 ? ` ${t('overlap')}` : null}
      </p>
    );
  }

  return (
    <div className="flex max-w-2xl flex-col gap-4 py-4">
      <div>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-lg">{trail.name}</p>
      </div>
      <p className="text-text-muted">{t('intro')}</p>

      <div className="flex flex-col gap-1">
        <span className="font-semibold">{t('format.legend')}</span>
        <SegmentedControl
          label={t('format.legend')}
          value={orientation}
          onValueChange={(value) => {
            setOrientation(value as Orientation);
            setStatus({ kind: 'idle' });
          }}
          options={ORIENTATIONS.map((value) => ({ value, label: t(`format.${value}`) }))}
          className="self-start"
        />
      </div>
      <div className="flex flex-col gap-1">
        <span className="font-semibold">{t('scale.legend')}</span>
        <SegmentedControl
          label={t('scale.legend')}
          value={String(scale)}
          onValueChange={(value) => {
            setScale(Number(value) as PrintScale);
            setStatus({ kind: 'idle' });
          }}
          options={PRINT_SCALES.map((value) => ({
            value: String(value),
            label: formatScale(value, number),
          }))}
          className="self-start"
        />
      </div>

      {planMessage}

      {config.isError && !config.data ? (
        <div className="flex flex-col items-start gap-2">
          <Callout variant="critical" title={t('errors.config')} />
          <Button onClick={() => void config.refetch()}>{t('retry')}</Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          onClick={() => void download()}
          disabled={plan.kind !== 'ok' || !config.data || busy}
        >
          {t('download')}
        </Button>
        <Link
          href={`/trails/${encodeURIComponent(trail.slug)}`}
          className="inline-flex min-h-11 items-center underline"
        >
          {t('back')}
        </Link>
      </div>

      <div role="status" aria-live="polite" className="flex flex-col gap-2">
        {config.isPending ? <p>{t('loading')}</p> : null}
        {status.kind === 'preparing' ? <p>{t('preparing')}</p> : null}
        {status.kind === 'working' ? (
          <>
            <p>{t('progress', { page: status.page, total: status.total })}</p>
            <progress
              className="w-full"
              value={status.page - 1}
              max={status.total}
              aria-label={t('progress', { page: status.page, total: status.total })}
            />
          </>
        ) : null}
        {status.kind === 'done' ? <p>{t('done')}</p> : null}
      </div>
      {status.kind === 'error' ? (
        <Callout variant="critical" title={t(`errors.${status.code}`)} />
      ) : null}
    </div>
  );
}
