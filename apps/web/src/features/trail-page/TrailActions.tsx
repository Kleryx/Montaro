'use client';

import {
  Button,
  DownloadIcon,
  PrinterIcon,
  RouteIcon,
  SwapIcon,
  Tooltip,
  TooltipProvider,
  buttonVariants,
} from '@montaro/ui';
import { useTranslations } from 'next-intl';

import './trail-actions.css';

import { API_URL } from '@/lib/api';
import { FlyoverButton } from '@/features/map-flyover/FlyoverButton';
import { FavoriteButton } from '@/features/favorites/FavoriteButton';
import { ReportButton } from '@/features/trail-reports/ReportButton';
import { SendToDeviceButton } from '@/features/device-send/SendToDeviceButton';
import { CompareBar } from '@/features/trail-compare/CompareBar';
import { CompareToggle } from '@/features/trail-compare/CompareToggle';
import { ShareOnward } from '@/features/community/share/ShareOnward';
import { Link } from '@/i18n/navigation';

import type { TrailDetail } from './api';
import { useTrailPage } from './context';

/**
 * Under the numbers: "Plan from here" first, then reverse, GPX, the 3D preview and compare; on the
 * right the round icon buttons (favourite, share, report, print). Each icon moves and takes a colour
 * on hover (`mt-ico-*` in globals.css).
 */
export function TrailActions({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const { direction, setDirection } = useTrailPage();
  const reversed = direction === 'reverse';
  const slug = encodeURIComponent(trail.slug);
  const button = buttonVariants({ variant: 'secondary' });
  return (
    <TooltipProvider>
    <nav aria-label={t('actions.label')} className="flex flex-wrap items-center gap-2">
      <span className="mt-ico mt-ico-route contents">
        <Link
          href={`/plan?from_trail=${slug}`}
          className={`${buttonVariants({ variant: 'primary' })} w-full sm:w-auto`}
        >
          <RouteIcon />
          {t('actions.plan')}
        </Link>
      </span>
      <span className="mt-ico mt-ico-swap contents">
        <Button
          variant="secondary"
          aria-pressed={reversed}
          onClick={() => setDirection(reversed ? 'forward' : 'reverse')}
        >
          <SwapIcon />
          {t('direction.reverse')}
        </Button>
      </span>
      <span className="mt-ico mt-ico-down contents">
        <a href={`${API_URL}/api/v1/trails/${slug}/gpx?direction=${direction}`} className={button}>
          <DownloadIcon />
          {t('actions.gpx')}
        </a>
      </span>
      <span className="mt-ico mt-ico-3d contents">
        <FlyoverButton trail={trail} />
      </span>
      <span className="mt-ico mt-ico-plus contents">
        <CompareToggle slug={trail.slug} name={trail.name} />
      </span>
      <CompareBar />
      <span className="flex items-center gap-2 sm:ml-auto">
        <span className="mt-ico mt-ico-heart contents">
          <FavoriteButton kind="trail" id={trail.id} />
        </span>
        <span className="mt-ico mt-ico-share contents">
          <ShareOnward iconOnly place={{ kind: 'trail', id: trail.id, name: trail.name }} />
        </span>
        <span className="mt-ico mt-ico-watch contents">
          <SendToDeviceButton trail={trail} iconOnly />
        </span>
        <span className="mt-ico mt-ico-flag contents">
          <ReportButton trail={trail} iconOnly />
        </span>
        <span className="mt-ico mt-ico-print contents">
        <Tooltip content={t('actions.print')}>
          <Link
            href={`/trails/${slug}/print`}
            aria-label={t('actions.print')}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-text transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <PrinterIcon />
          </Link>
        </Tooltip>
        </span>
      </span>
    </nav>
    </TooltipProvider>
  );
}
