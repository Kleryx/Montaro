import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import { SosButton } from '@/components/SosButton';
import { LinkGroup, LinkRow } from '@/components/ui/LinkRow';
import { Button } from '@/features/auth';

import {
  alertIcon,
  cardIcon,
  dashboardIcon,
  groupIcon,
  heartIcon,
  listIcon,
  offlineIcon,
  planIcon,
  plannerIcon,
  savedIcon,
  shareIcon,
  signalIcon,
  toursIcon,
} from './icons';

type Go = (path: string) => void;

/** Where "Activitatea mea" leads; the same rows in the tab's menu and on its page. */
export function ActivityLinks({ onGo }: { onGo?: () => void }): ReactNode {
  const t = useTranslations('mobile-common');
  const more = useTranslations('mobile-more');
  const router = useRouter();
  const go: Go = (path) => {
    onGo?.();
    router.push(path as never);
  };
  return (
    <>
      <Button label={t('hub.record')} onPress={() => go('/record')} />
      <LinkGroup>
        <LinkRow icon={listIcon} label={t('hub.activities')} hint={t('hub.activitiesHint')} onPress={() => go('/activities')} />
        <LinkRow icon={dashboardIcon} label={more('nav.dashboard')} hint={more('nav.dashboardHint')} onPress={() => go('/dashboard')} />
        <LinkRow icon={heartIcon} label={more('nav.favorites')} hint={more('nav.favoritesHint')} onPress={() => go('/favorites')} />
        <LinkRow icon={plannerIcon} label={more('nav.planner')} hint={more('nav.plannerHint')} onPress={() => go('/planner')} />
        <LinkRow icon={toursIcon} label={more('nav.myTours')} hint={more('nav.myToursHint')} onPress={() => go('/tours/mine')} />
        <LinkRow icon={savedIcon} label={t('hub.saved')} hint={t('hub.savedHint')} onPress={() => go('/saved')} />
        <LinkRow icon={planIcon} label={t('hub.tripPlans')} hint={t('hub.tripPlansHint')} onPress={() => go('/trip-plans')} />
        <LinkRow icon={offlineIcon} label={t('hub.offline')} hint={t('hub.offlineHint')} onPress={() => go('/offline')} />
      </LinkGroup>
    </>
  );
}

/** Where "Siguranță" leads: SOS first, then the emergency tools. */
export function SafetyLinks({ onGo }: { onGo?: () => void }): ReactNode {
  const t = useTranslations('mobile-common');
  const more = useTranslations('mobile-more');
  const router = useRouter();
  const go: Go = (path) => {
    onGo?.();
    router.push(path as never);
  };
  return (
    <>
      <SosButton onPress={onGo} />
      <LinkGroup>
        <LinkRow icon={cardIcon} label={t('hub.emergency')} hint={t('hub.emergencyHint')} onPress={() => go('/emergency')} />
        <LinkRow icon={shareIcon} label={t('hub.liveShare')} hint={t('hub.liveShareHint')} onPress={() => go('/live-share')} />
        <LinkRow icon={groupIcon} label={t('hub.groups')} hint={t('hub.groupsHint')} onPress={() => go('/group')} />
        <LinkRow icon={signalIcon} label={t('hub.signal')} hint={t('hub.signalHint')} onPress={() => go('/signal')} />
        <LinkRow icon={alertIcon} label={more('nav.alerts')} hint={more('nav.alertsHint')} onPress={() => go('/alerts')} />
      </LinkGroup>
    </>
  );
}
