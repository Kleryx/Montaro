'use client';

import { SegmentedControl } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { ApiError } from '@/lib/api';
import { fetchTrail, retiredDetailsSchema, trailKey } from '@/features/trail-page/api';
import type { TrailLoad } from '@/features/trail-page/load';
import {
  TrailLoadError,
  TrailLoading,
  TrailNotFound,
  TrailRetired,
} from '@/features/trail-page/States';

import { TrailCardView } from '@/features/trail-card/TrailCardView';
import type { TrailDetail } from '@/features/trail-page/api';

import { MapPrintView } from './MapPrintView';

type PrintKind = 'map' | 'card';

/**
 * One place for everything printable: the A4 map as a PDF (at a scale, over several sheets) or
 * the pocket card (one A6 sheet with the essentials). `#card` opens the card.
 */
function PrintChooser({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('map-print');
  const [kind, setKind] = useState<PrintKind>('map');
  useEffect(() => {
    if (window.location.hash === '#card') setKind('card');
  }, []);
  const choose = (value: PrintKind) => {
    setKind(value);
    window.history.replaceState(null, '', value === 'card' ? '#card' : window.location.pathname);
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="print:hidden">
        <SegmentedControl
          label={t('kind.label')}
          value={kind}
          onValueChange={(value) => choose(value as PrintKind)}
          options={[
            { value: 'map', label: t('kind.map') },
            { value: 'card', label: t('kind.card') },
          ]}
        />
        <p className="mt-2 text-sm text-text-muted">{t(`kind.${kind}Hint`)}</p>
      </div>
      {kind === 'map' ? <MapPrintView trail={trail} /> : <TrailCardView trail={trail} />}
    </div>
  );
}

/** Same loading contract as the trail page: the server value first, the browser when needed. */
export function MapPrintPage({ slug, initial }: { slug: string; initial: TrailLoad }) {
  const query = useQuery({
    queryKey: trailKey(slug),
    queryFn: ({ signal }) => fetchTrail(slug, signal),
    initialData: initial.kind === 'ok' ? initial.trail : undefined,
    enabled: initial.kind !== 'retired' && initial.kind !== 'missing',
  });

  if (initial.kind === 'retired') return <TrailRetired details={initial.details} />;
  if (initial.kind === 'missing') return <TrailNotFound />;
  if (query.data) return <PrintChooser trail={query.data} />;
  if (query.error instanceof ApiError) {
    if (query.error.status === 404) return <TrailNotFound />;
    if (query.error.status === 410) {
      const details = retiredDetailsSchema.safeParse(query.error.details);
      return <TrailRetired details={details.success ? details.data : {}} />;
    }
  }
  if (query.isError) return <TrailLoadError onRetry={() => void query.refetch()} />;
  return <TrailLoading />;
}
