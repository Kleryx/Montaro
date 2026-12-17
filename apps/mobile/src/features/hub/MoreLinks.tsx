import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import { LinkGroup, LinkRow } from '@/components/ui/LinkRow';
import { useMe } from '@/features/auth';
import { hasAdminAccess } from '@/features/more/api';

import {
  adminIcon,
  bellIcon,
  communityIcon,
  eventsIcon,
  gearIcon,
  guideIcon,
  helpIcon,
  learnIcon,
  newsIcon,
  playIcon,
  startIcon,
  toursIcon,
} from './icons';

/**
 * The pages the web keeps in its header and menus, on the Profile tab (#1483): what to read and
 * discover, how to prepare, and the account's own pages. Administration only for the team's roles.
 */
export function MoreLinks(): ReactNode {
  const t = useTranslations('mobile-more');
  const router = useRouter();
  const me = useMe();
  const go = (path: string) => router.push(path as never);
  const roles = me.data?.roles.map((entry) => entry.role) ?? [];
  const signedIn = Boolean(me.data);
  return (
    <>
      <LinkGroup title={t('nav.sectionDiscover')}>
        <LinkRow icon={newsIcon} label={t('nav.news')} hint={t('nav.newsHint')} onPress={() => go('/news')} />
        <LinkRow icon={communityIcon} label={t('nav.community')} hint={t('nav.communityHint')} onPress={() => go('/community')} />
        <LinkRow icon={toursIcon} label={t('nav.tours')} hint={t('nav.toursHint')} onPress={() => go('/tours')} />
        <LinkRow icon={eventsIcon} label={t('nav.events')} hint={t('nav.eventsHint')} onPress={() => go('/events')} />
        <LinkRow icon={guideIcon} label={t('nav.guides')} hint={t('nav.guidesHint')} onPress={() => go('/guides')} />
      </LinkGroup>
      <LinkGroup title={t('nav.sectionLearn')}>
        <LinkRow icon={startIcon} label={t('nav.start')} hint={t('nav.startHint')} onPress={() => go('/start')} />
        <LinkRow icon={learnIcon} label={t('nav.learn')} hint={t('nav.learnHint')} onPress={() => go('/learn')} />
        <LinkRow icon={playIcon} label={t('nav.tutorials')} hint={t('nav.tutorialsHint')} onPress={() => go('/tutorials')} />
        <LinkRow icon={helpIcon} label={t('nav.help')} hint={t('nav.helpHint')} onPress={() => go('/help')} />
      </LinkGroup>
      {signedIn ? (
        <LinkGroup title={t('nav.sectionAccount')}>
          <LinkRow icon={bellIcon} label={t('nav.notifications')} hint={t('nav.notificationsHint')} onPress={() => go('/notifications')} />
          <LinkRow icon={gearIcon} label={t('nav.gear')} hint={t('nav.gearHint')} onPress={() => go('/gear')} />
          {hasAdminAccess(roles) ? (
            <LinkRow icon={adminIcon} label={t('nav.admin')} hint={t('nav.adminHint')} onPress={() => go('/admin')} />
          ) : null}
        </LinkGroup>
      ) : null}
    </>
  );
}
