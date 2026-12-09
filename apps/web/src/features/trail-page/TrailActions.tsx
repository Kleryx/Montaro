'use client';

import { buttonVariants } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { API_URL } from '@/lib/api';
import { AddToCollectionButton } from '@/features/collections/AddToCollectionButton';
import { SendToDeviceButton } from '@/features/device-send/SendToDeviceButton';
import { FlyoverButton } from '@/features/map-flyover/FlyoverButton';
import { MarkingReportButton } from '@/features/marking-reports/MarkingReportButton';
import { OsmNoteButton } from '@/features/osm-note/OsmNoteButton';
import { SaveTrailButton } from '@/features/saved-trails/SaveTrailButton';
import { ReportButton } from '@/features/trail-reports/ReportButton';
import { TrailCardLink } from '@/features/trail-card/TrailCardLink';
import { Link } from '@/i18n/navigation';

import type { TrailDetail } from './api';
import { useTrailPage } from './context';

/** In the page flow, under the numbers: "Plan from here" first, then save, GPX and print (#604). */
export function TrailActions({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const { direction } = useTrailPage();
  const slug = encodeURIComponent(trail.slug);
  const button = buttonVariants({ variant: 'secondary' });
  return (
    <nav
      aria-label={t('actions.label')}
      className="flex flex-wrap items-center gap-2"
    >
      <Link
        href={`/plan?from_trail=${slug}`}
        className={`${buttonVariants({ variant: 'primary' })} w-full sm:w-auto`}
      >
        {t('actions.plan')}
      </Link>
      <SaveTrailButton trail={trail} />
      <a href={`${API_URL}/api/v1/trails/${slug}/gpx?direction=${direction}`} className={button}>
        {t('actions.gpx')}
      </a>
      <Link href={`/trails/${slug}/print`} className={button}>
        {t('actions.print')}
      </Link>
      <AddToCollectionButton trail={trail} />
      <SendToDeviceButton trail={trail} />
      <TrailCardLink trail={trail} />
      <ReportButton trail={trail} />
      <OsmNoteButton trail={trail} />
      <MarkingReportButton trail={trail} />
      <FlyoverButton trail={trail} />
    </nav>
  );
}
