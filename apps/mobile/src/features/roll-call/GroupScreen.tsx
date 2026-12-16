import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, ScrollView, Share, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useFormatter, useTranslations } from 'use-intl';

import { useMe } from '@/features/auth';
import { ApiError } from '@/lib/api';
import { usePreferences } from '@/providers/preferences';

import { Button, Choice } from '../recording/ui';
import {
  createInvite,
  deleteGroup,
  removeMember,
  saveCheckpoints,
  sendRsvp,
} from './api';
import { useGroup, useProximityAlerts } from './hooks';
import { MAX_CHECKPOINTS, type Group, type RollCallRecord, type Rsvp } from './schemas';
import { loadCalls, removeGroup } from './store';
import { Body, Field, Notice, Title, go, styles } from './ui';

const RSVPS: Rsvp[] = ['going', 'maybe', 'not_going'];

interface Draft {
  name: string;
  lon: number;
  lat: number;
}

export function GroupScreen(): ReactNode {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const t = useTranslations('mobile-roll-call');
  const format = useFormatter();
  const { palette } = usePreferences();
  const me = useMe();
  const { data: group, source, error, refresh } = useGroup(id);
  const serviceNotification = useMemo(
    () => ({ title: t('proximity.serviceTitle'), body: t('proximity.serviceBody') }),
    [t],
  );
  const proximity = useProximityAlerts(
    group,
    (point) => t('proximity.notification', { point }),
    serviceNotification,
  );

  const [calls, setCalls] = useState<Record<string, RollCallRecord>>({});
  const [message, setMessage] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [inviteText, setInviteText] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [pointName, setPointName] = useState('');

  useEffect(() => {
    void loadCalls(id).then(setCalls);
  }, [id, group]);

  const myId = me.data?.id ?? null;
  const mine = group?.members.find((member) => member.user_id === myId) ?? null;
  const isOrganizer = mine?.role === 'organizer';
  const canCall = mine?.role === 'organizer' || mine?.role === 'guide';
  const editable = drafts ?? group?.checkpoints.map((c) => ({ name: c.name, lon: c.lon, lat: c.lat })) ?? [];

  const fail = (cause: unknown): void => {
    const code = cause instanceof ApiError ? cause.code : 'failed';
    const known = ['unauthorized', 'not_a_member', 'not_found', 'group_full', 'invite_expired'];
    setMessage({ kind: 'error', text: t(`errors.${known.includes(code) ? code : 'failed'}`) });
  };

  async function onRsvp(status: Rsvp): Promise<void> {
    setMessage(null);
    try {
      await sendRsvp(id, status);
      setMessage({ kind: 'info', text: t('group.rsvp.sent') });
      refresh();
    } catch (cause) {
      fail(cause);
    }
  }

  async function onInvite(): Promise<void> {
    setMessage(null);
    try {
      const invite = await createInvite(id);
      const until = format.dateTime(new Date(invite.expires_at), { dateStyle: 'medium', timeStyle: 'short' });
      setInviteText(t('group.inviteShare', { time: until }) + ` ${invite.invite_url}`);
      try {
        await Share.share({ message: t('group.inviteMessage', { url: invite.invite_url }) });
      } catch {
        // The share sheet was closed; the code stays on screen.
      }
    } catch (cause) {
      fail(cause);
    }
  }

  function confirm(title: string, body: string, action: () => Promise<void>): void {
    Alert.alert(title, body, [
      { text: t('group.cancel'), style: 'cancel' },
      { text: title, style: 'destructive', onPress: () => void action() },
    ]);
  }

  async function onRemove(userId: string, self: boolean): Promise<void> {
    try {
      await removeMember(id, userId);
      if (self) {
        await removeGroup(id);
        router.replace('/group' as never);
      } else {
        refresh();
      }
    } catch (cause) {
      fail(cause);
    }
  }

  async function onDelete(): Promise<void> {
    try {
      await deleteGroup(id);
      await removeGroup(id);
      router.replace('/group' as never);
    } catch (cause) {
      fail(cause);
    }
  }

  async function addHere(): Promise<void> {
    setMessage(null);
    if (editable.length >= MAX_CHECKPOINTS) {
      setMessage({ kind: 'error', text: t('group.maxCheckpoints') });
      return;
    }
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error('denied');
      const fix = await Location.getCurrentPositionAsync({});
      const name = pointName.trim();
      if (name === '') return setMessage({ kind: 'error', text: t('errors.nameRequired') });
      setDrafts([...editable, { name, lon: fix.coords.longitude, lat: fix.coords.latitude }]);
      setPointName('');
    } catch {
      setMessage({ kind: 'error', text: t('errors.position') });
    }
  }

  async function onSaveCheckpoints(): Promise<void> {
    setMessage(null);
    try {
      await saveCheckpoints(id, editable);
      setDrafts(null);
      setMessage({ kind: 'info', text: t('group.saved') });
      refresh();
    } catch (cause) {
      fail(cause);
    }
  }

  const gone = error === 'not_a_member' || error === 'not_found';
  if (!group) {
    return (
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.content}>
        {error ? (
          <Notice kind="error" prefix="!">
            {t(`errors.${error === 'unauthorized' || gone ? error : 'failed'}`)}
          </Notice>
        ) : (
          <Body muted>{t('common.loading')}</Body>
        )}
        <Button label={t('common.back')} kind="secondary" onPress={() => go('/group')} />
      </ScrollView>
    );
  }

  const detail = (g: Group): ReactNode => (
    <>
      <Body muted>
        {t('group.starts', {
          time: g.start_at
            ? format.dateTime(new Date(g.start_at), { dateStyle: 'medium', timeStyle: 'short' })
            : t('common.unknown'),
        })}
      </Body>
      {g.meeting_point ? (
        <Body muted>
          {t('group.meeting', { label: g.meeting_point.label || t('common.unknown') })}
        </Body>
      ) : null}
      {g.plan ? <Body muted>{t('group.plan', { title: g.plan.title ?? g.plan.name ?? t('common.unknown') })}</Body> : null}
      {g.trail ? <Body muted>{t('group.trail', { title: g.trail.title ?? g.trail.name ?? t('common.unknown') })}</Body> : null}
      {g.notes ? <Body>{g.notes}</Body> : null}
    </>
  );

  return (
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Title>{group.name}</Title>
      {source === 'device' && !gone ? <Notice prefix="ⓘ">{t('notice.device')}</Notice> : null}
      {message ? (
        <Notice kind={message.kind} prefix={message.kind === 'error' ? '!' : '✓'}>
          {message.text}
        </Notice>
      ) : null}
      {detail(group)}

      <View style={{ gap: 8 }}>
        <Body>{t('group.rsvp.title')}</Body>
        <View accessibilityRole="radiogroup" style={styles.row}>
          {RSVPS.map((status) => (
            <Choice
              key={status}
              label={t(`group.rsvp.${status}`)}
              selected={mine?.rsvp === status}
              onPress={() => void onRsvp(status)}
            />
          ))}
        </View>
      </View>

      <Title>{t('group.members', { count: group.members.length })}</Title>
      {group.members.map((member) => {
        const self = member.user_id === myId;
        return (
          <View
            key={member.user_id}
            style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
          >
            <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>
              {member.display_name} ({t(`group.role.${member.role}`)})
            </Text>
            <Text style={{ color: palette['text-muted'], fontSize: 14 }}>
              {member.rsvp ? t(`group.rsvp.${member.rsvp}`) : t('group.rsvp.none')}
            </Text>
            {self ? (
              <Button
                label={t('group.leave')}
                kind="danger"
                onPress={() =>
                  confirm(t('group.removeConfirmTitle'), t('group.removeConfirmBody'), () =>
                    onRemove(member.user_id, true),
                  )
                }
              />
            ) : isOrganizer ? (
              <Button
                label={t('group.removeMember', { name: member.display_name })}
                kind="secondary"
                onPress={() => void onRemove(member.user_id, false)}
              />
            ) : null}
          </View>
        );
      })}
      {isOrganizer ? (
        <>
          <Button label={t('group.invite')} kind="secondary" onPress={() => void onInvite()} />
          {inviteText ? <Text selectable style={{ color: palette.text }}>{inviteText}</Text> : null}
        </>
      ) : null}

      <Title>{t('group.checkpoints', { count: group.checkpoints.length })}</Title>
      {group.checkpoints.length === 0 ? <Body muted>{t('group.noCheckpoints')}</Body> : null}
      {[...group.checkpoints]
        .sort((a, b) => a.order - b.order)
        .map((checkpoint) => {
          const last = calls[checkpoint.id];
          return (
            <View
              key={checkpoint.id}
              style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
            >
              <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>
                {checkpoint.order + 1}. {checkpoint.name}
              </Text>
              {last ? (
                <Text style={{ color: palette['text-muted'], fontSize: 14 }}>
                  {t('group.lastCall', {
                    time: format.dateTime(new Date(last.takenAt), { dateStyle: 'short', timeStyle: 'short' }),
                    absent: last.absentUserIds.length,
                  })}
                </Text>
              ) : null}
              {canCall ? (
                <Button
                  label={t('group.doRollCall')}
                  onPress={() =>
                    go(
                      `/group/${encodeURIComponent(group.id)}/roll-call?checkpointId=${encodeURIComponent(checkpoint.id)}`,
                    )
                  }
                />
              ) : null}
            </View>
          );
        })}

      {canCall ? (
        <View style={{ gap: 8 }}>
          <Body>{t('proximity.title')}</Body>
          <Body muted>{t('proximity.body')}</Body>
          {proximity.state === 'on' ? (
            <>
              <Notice prefix="✓">{t('proximity.on')}</Notice>
              <Button label={t('proximity.stop')} kind="secondary" onPress={() => void proximity.stop()} />
            </>
          ) : (
            <>
              {proximity.state !== 'off' ? (
                <Notice kind="error" prefix="!">{t(`proximity.${proximity.state}`)}</Notice>
              ) : null}
              <Button label={t('proximity.start')} onPress={() => void proximity.start()} />
              {proximity.state === 'notifications_off' || proximity.state === 'location_denied' ? (
                <Button label={t('proximity.settings')} kind="secondary" onPress={proximity.openSettings} />
              ) : null}
            </>
          )}
        </View>
      ) : null}

      {isOrganizer ? (
        <View style={{ gap: 10 }}>
          <Title>{t('group.edit')}</Title>
          {editable.map((point, index) => (
            <Button
              key={`${point.name}-${index}`}
              label={t('group.remove', { name: `${index + 1}. ${point.name}` })}
              kind="secondary"
              onPress={() => setDrafts(editable.filter((_, i) => i !== index))}
            />
          ))}
          <Field label={t('group.pointName')} value={pointName} onChangeText={setPointName} maxLength={80} />
          <Button label={t('group.addHere')} kind="secondary" onPress={() => void addHere()} />
          <Button label={t('group.saveCheckpoints')} onPress={() => void onSaveCheckpoints()} />
          <Button
            label={t('group.deleteGroup')}
            kind="danger"
            onPress={() => confirm(t('group.deleteConfirmTitle'), t('group.deleteConfirmBody'), onDelete)}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}
