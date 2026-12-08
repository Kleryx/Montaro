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

/** Fixed at the bottom on small screens, above the navigation bar. */
export function TrailActions({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const { direction } = useTrailPage();
  const slug = encodeURIComponent(trail.slug);
  const button = buttonVariants({ variant: 'secondary' });
  return (
    <nav
      aria-label={t('actions.label')}
      className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 flex flex-nowrap items-center gap-2 overflow-x-auto border-t border-border bg-surface px-3 py-2 [&>*]:shrink-0 md:static md:z-auto md:flex-wrap md:justify-start md:overflow-visible md:border-0 md:bg-transparent md:px-0"
    >
      <SaveTrailButton trail={trail} />
      <Link href={`/plan?from_trail=${slug}`} className={buttonVariants({ variant: 'primary' })}>
        {t('actions.plan')}
      </Link>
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
