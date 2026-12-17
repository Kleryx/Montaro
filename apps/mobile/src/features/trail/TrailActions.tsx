import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslations } from 'use-intl';

import { ContributeButton } from '@/features/contribute/ContributeButton';
import { useMe } from '@/features/auth/session';
import { webUrl } from '@/features/auth/config';
import { heartIcon, navigateIcon, shareOutIcon } from '@/features/hub/icons';
import { favoriteIdsKey } from '@/features/more/api';
import { SaveOfflineButton } from '@/features/offline-trails/SaveOfflineButton';
import { useIsOffline } from '@/lib/network';
import { usePreferences } from '@/providers/preferences';

import { fetchSavedIds, type TrailDetail } from './api';
import { setTrailSaved } from './save';
import { ActionButton, Notice } from './ui';

const SAVED_IDS_KEY = ['saved-trails', 'ids'] as const;

type Message = 'queued' | 'unsaveQueued' | 'loginRequired' | 'saveFailed' | 'shareFailed' | null;

/** The saved trail's heart: filled in the marking red, like the web's favourite (#1483). */
function filledHeart(red: string) {
  return (): ReactNode => (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill={red} stroke={red} strokeWidth={2} strokeLinejoin="round">
      <Path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
    </Svg>
  );
}

/** Save (through the send queue), offline slot, navigate, contribute slot, share. */
export function TrailActions({ trail }: { trail: TrailDetail }): ReactNode {
  const t = useTranslations('mobile-trail');
  const router = useRouter();
  const client = useQueryClient();
  const { locale, palette } = usePreferences();
  const offline = useIsOffline();
  const me = useMe();
  const signedIn = !!me.data;
  const ids = useQuery({
    queryKey: SAVED_IDS_KEY,
    queryFn: ({ signal }) => fetchSavedIds(signal),
    enabled: signedIn && !offline,
    retry: false,
  });
  const [override, setOverride] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const saved = override ?? ids.data?.includes(trail.id) ?? false;

  const toggleSave = async (): Promise<void> => {
    if (!signedIn) {
      setMessage('loginRequired');
      return;
    }
    const next = !saved;
    setBusy(true);
    setMessage(null);
    try {
      const outcome = await setTrailSaved(trail.id, next);
      if (outcome === 'done') {
        setOverride(next);
        await client.invalidateQueries({ queryKey: SAVED_IDS_KEY });
        // The same list as the hearts on the cards and the favourites page (#1483).
        void client.invalidateQueries({ queryKey: favoriteIdsKey });
      } else if (outcome === 'queued') {
        setOverride(next);
        setMessage(next ? 'queued' : 'unsaveQueued');
      } else if (outcome === 'unauthorized') {
        setMessage('loginRequired');
      } else {
        setMessage('saveFailed');
      }
    } catch {
      setMessage('saveFailed');
    } finally {
      setBusy(false);
    }
  };

  const share = async (): Promise<void> => {
    setMessage(null);
    const url = webUrl(`/trails/${encodeURIComponent(trail.slug)}`, locale);
    try {
      await Share.share({ message: t('actions.shareMessage', { name: trail.name, url }), url });
    } catch {
      setMessage('shareFailed');
    }
  };

  return (
    <View accessibilityLabel={t('actions.label')} style={styles.wrap}>
      {/* One main action, the rest quieter beside each other (#1354), as on the web's trail page. */}
      <ActionButton
        primary
        label={t('actions.navigate')}
        icon={navigateIcon}
        onPress={() => router.push({ pathname: '/navigate', params: { trail: trail.slug } })}
      />
      <View style={styles.row}>
        <ActionButton
          label={busy ? t('actions.saving') : saved ? t('actions.saved') : t('actions.save')}
          hint={saved ? t('actions.unsave') : undefined}
          pressed={saved}
          icon={saved ? filledHeart(palette['mark-red']) : heartIcon}
          disabled={busy}
          onPress={() => void toggleSave()}
        />
        <SaveOfflineButton slug={trail.slug} trailId={trail.id} />
        <ActionButton label={t('actions.share')} icon={shareOutIcon} onPress={() => void share()} />
        <ContributeButton slug={trail.slug} trailId={trail.id} />
      </View>
      {message ? (
        <View accessibilityLiveRegion="polite">
          <Notice alert={message === 'saveFailed' || message === 'shareFailed'}>
            {t(`actions.${message}`)}
          </Notice>
          {message === 'loginRequired' ? (
            <ActionButton label={t('actions.login')} onPress={() => router.push('/login')} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
