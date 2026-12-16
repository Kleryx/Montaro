import { useMemo, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useFormatter, useTranslations } from 'use-intl';

import { useMe } from '@/features/auth';
import { usePreferences } from '@/providers/preferences';

import { Button } from '../recording/ui';
import { useGroups } from './hooks';
import { Body, Notice, Title, go, styles } from './ui';

/** My groups: the saved list shows first, so it opens without a connection. */
export function GroupsScreen(): ReactNode {
  const t = useTranslations('mobile-roll-call');
  const format = useFormatter();
  const { palette } = usePreferences();
  const { data, source, error } = useGroups();
  const me = useMe();
  const signedOut = me.data === null && error === 'unauthorized';
  const rows = useMemo(() => data, [data]);

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.content}>
      <Title>{t('list.title')}</Title>
      {source === 'device' && error !== 'unauthorized' ? (
        <Notice prefix="ⓘ">{t('notice.device')}</Notice>
      ) : null}
      {signedOut ? (
        <>
          <Notice prefix="ⓘ">{t('notice.signIn')}</Notice>
          <Button label={t('notice.signInAction')} onPress={() => go('/login')} />
        </>
      ) : null}
      {rows.length === 0 && source !== 'loading' && !signedOut ? (
        <Body muted>{t('list.empty')}</Body>
      ) : null}
      {rows.map((group) => (
        <Pressable
          key={group.id}
          accessibilityRole="button"
          accessibilityLabel={`${group.name}. ${t('list.members', { count: group.members.length })}`}
          onPress={() => go(`/group/${encodeURIComponent(group.id)}`)}
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, minHeight: 44 }]}
        >
          <Text style={{ color: palette.text, fontSize: 17, fontWeight: '700' }}>{group.name}</Text>
          <Text style={{ color: palette['text-muted'], fontSize: 14 }}>
            {group.start_at
              ? t('list.starts', { time: format.dateTime(new Date(group.start_at), { dateStyle: 'medium', timeStyle: 'short' }) })
              : t('list.starts', { time: t('common.unknown') })}
          </Text>
          <Text style={{ color: palette['text-muted'], fontSize: 14 }}>
            {t('list.members', { count: group.members.length })}
          </Text>
        </Pressable>
      ))}
      <View style={{ gap: 10 }}>
        <Button label={t('list.create')} onPress={() => go('/group/new')} />
        <Button label={t('list.join')} kind="secondary" onPress={() => go('/group/join')} />
      </View>
    </ScrollView>
  );
}
