import { type UseMutationResult, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import {
  Badge,
  Card,
  Empty,
  ErrorView,
  Heading,
  Intro,
  kitStyles,
  Loading,
  Muted,
  PrimaryButton,
  RequireLogin,
  Screen,
  SecondaryButton,
} from '@/components/kit';
import { Text } from '@/components/ui/Text';
import { useMe } from '@/features/auth';
import { webUrl } from '@/features/auth/config';
import { usePreferences } from '@/providers/preferences';

import {
  decideModeration,
  fetchFeedbackNotes,
  fetchMarkingReports,
  fetchModerationQueue,
  fetchPendingEvents,
  hasAdminAccess,
  type ModerationAction,
  setEventStatus,
  setFeedbackNoteStatus,
  setMarkingReportStatus,
} from './api';
import { useOpenLink } from './content-screens';
import { formatAgo, formatDate } from './format';

/**
 * The team's quick actions on the phone (#1483): the moderation queue, marking reports, feedback
 * notes and proposed events. Everything else stays on the web's admin, one tap away.
 */

function useAction<T>(fn: (args: T) => Promise<unknown>, keys: string[][]): UseMutationResult<unknown, Error, T> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      for (const key of keys) void client.invalidateQueries({ queryKey: key });
    },
  });
}

function Section({ title, count, children }: { title: string; count: number | null; children: ReactNode }): ReactNode {
  return (
    <View style={styles.section}>
      <View style={kitStyles.row}>
        <Heading>{title}</Heading>
        {count != null && count > 0 ? <Badge label={String(count)} tone="accent" /> : null}
      </View>
      {children}
    </View>
  );
}

function Moderation(): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const queue = useQuery({ queryKey: ['admin', 'moderation'], queryFn: ({ signal }) => fetchModerationQueue(signal) });
  const decide = useAction(
    ({ id, action }: { id: string; action: ModerationAction }) => decideModeration(id, action),
    [['admin', 'moderation']],
  );
  const items = queue.data?.items ?? [];
  return (
    <Section title={t('admin.moderation')} count={queue.data ? items.length : null}>
      {queue.isPending ? (
        <Loading />
      ) : queue.isError ? (
        <ErrorView error={queue.error} onRetry={() => void queue.refetch()} />
      ) : items.length === 0 ? (
        <Muted>{t('admin.empty')}</Muted>
      ) : (
        items.map((item) => (
          <Card key={item.id}>
            <View style={kitStyles.wrap}>
              <Badge label={item.target.type} />
              <Badge label={t('admin.flags', { count: item.flags_count })} tone="red" />
              {item.reasons.slice(0, 3).map((reason) => (
                <Badge key={reason} label={reason} tone="yellow" />
              ))}
            </View>
            {item.preview.author ? <Muted>{t('admin.author', { name: item.preview.author.display_name })}</Muted> : null}
            {item.preview.text ? (
              <Text style={{ color: palette.text, fontSize: 15, lineHeight: 21 }} numberOfLines={6}>
                {item.preview.text}
              </Text>
            ) : null}
            {item.preview.image_url ? (
              <Image source={{ uri: item.preview.image_url }} style={styles.preview} accessibilityIgnoresInvertColors />
            ) : null}
            <Muted>{formatAgo(item.created_at, locale, t('state.unknown'))}</Muted>
            <View style={kitStyles.wrap}>
              {(['approve', 'hide', 'warn', 'delete'] as const).map((action) => (
                <SecondaryButton
                  key={action}
                  label={t(`admin.${action}`)}
                  tone={action === 'delete' ? 'danger' : 'brand'}
                  disabled={decide.isPending}
                  onPress={() => decide.mutate({ id: item.id, action })}
                />
              ))}
            </View>
          </Card>
        ))
      )}
      {decide.isError ? <ErrorView error={decide.error} /> : null}
    </Section>
  );
}

function MarkingReports(): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const reports = useQuery({ queryKey: ['admin', 'marking'], queryFn: ({ signal }) => fetchMarkingReports(signal) });
  const update = useAction(
    ({ id, status }: { id: string; status: 'forwarded' | 'fixed' | 'rejected' }) => setMarkingReportStatus(id, status),
    [['admin', 'marking']],
  );
  const items = reports.data?.items ?? [];
  const unknown = t('state.unknown');
  return (
    <Section title={t('admin.markingReports')} count={reports.data ? items.length : null}>
      {reports.isPending ? (
        <Loading />
      ) : reports.isError ? (
        <ErrorView error={reports.error} onRetry={() => void reports.refetch()} />
      ) : items.length === 0 ? (
        <Muted>{t('admin.empty')}</Muted>
      ) : (
        items.map((report) => (
          <Card key={report.id}>
            <Badge
              label={t.has(`admin.kind.${report.kind}`) ? t(`admin.kind.${report.kind}`) : t('admin.kind.other')}
              tone="yellow"
            />
            <Text style={{ color: palette.text, fontWeight: '700', fontSize: 16 }}>{report.trail_name ?? unknown}</Text>
            {report.text ? <Muted>{report.text}</Muted> : null}
            <Muted>{t('admin.observed', { date: formatDate(report.observed_on, locale, unknown) })}</Muted>
            <View style={kitStyles.wrap}>
              {(['forwarded', 'fixed', 'rejected'] as const).map((status) => (
                <SecondaryButton
                  key={status}
                  label={t(`admin.${status}`)}
                  tone={status === 'rejected' ? 'danger' : 'brand'}
                  disabled={update.isPending}
                  onPress={() => update.mutate({ id: report.id, status })}
                />
              ))}
            </View>
          </Card>
        ))
      )}
      {update.isError ? <ErrorView error={update.error} /> : null}
    </Section>
  );
}

function FeedbackNotes(): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const notes = useQuery({ queryKey: ['admin', 'feedback'], queryFn: ({ signal }) => fetchFeedbackNotes(signal) });
  const update = useAction(
    ({ id, status }: { id: string; status: 'preluat' | 'rezolvat' | 'respins' }) => setFeedbackNoteStatus(id, status),
    [['admin', 'feedback']],
  );
  const items = notes.data?.items ?? [];
  const actions = [
    { status: 'preluat', label: t('admin.taken') },
    { status: 'rezolvat', label: t('admin.done') },
    { status: 'respins', label: t('admin.reject') },
  ] as const;
  return (
    <Section title={t('admin.feedback')} count={notes.data ? items.length : null}>
      {notes.isPending ? (
        <Loading />
      ) : notes.isError ? (
        <ErrorView error={notes.error} onRetry={() => void notes.refetch()} />
      ) : items.length === 0 ? (
        <Muted>{t('admin.empty')}</Muted>
      ) : (
        items.map((note) => (
          <Card key={note.id}>
            <Badge
              label={t.has(`admin.noteType.${note.type}`) ? t(`admin.noteType.${note.type}`) : t('admin.noteType.other')}
              tone="blue"
            />
            <Text style={{ color: palette.text, fontSize: 15, lineHeight: 21 }}>{note.text}</Text>
            <Muted numberOfLines={1}>{note.url}</Muted>
            <Muted>
              {note.author.display_name ? `${t('admin.author', { name: note.author.display_name })} · ` : ''}
              {formatAgo(note.created_at, locale, t('state.unknown'))}
            </Muted>
            <View style={kitStyles.wrap}>
              {actions.map((action) => (
                <SecondaryButton
                  key={action.status}
                  label={action.label}
                  tone={action.status === 'respins' ? 'danger' : 'brand'}
                  disabled={update.isPending}
                  onPress={() => update.mutate({ id: note.id, status: action.status })}
                />
              ))}
            </View>
          </Card>
        ))
      )}
      {update.isError ? <ErrorView error={update.error} /> : null}
    </Section>
  );
}

function PendingEvents(): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const link = useOpenLink();
  const events = useQuery({ queryKey: ['admin', 'events'], queryFn: ({ signal }) => fetchPendingEvents(signal) });
  const update = useAction(
    ({ id, status }: { id: string; status: 'approved' | 'rejected' }) => setEventStatus(id, status),
    [['admin', 'events'], ['events']],
  );
  const items = events.data?.items ?? [];
  const unknown = t('state.unknown');
  return (
    <Section title={t('admin.events')} count={events.data ? items.length : null}>
      {events.isPending ? (
        <Loading />
      ) : events.isError ? (
        <ErrorView error={events.error} onRetry={() => void events.refetch()} />
      ) : items.length === 0 ? (
        <Muted>{t('admin.empty')}</Muted>
      ) : (
        items.map((event) => (
          <Card key={event.id}>
            <Text style={{ color: palette.text, fontWeight: '700', fontSize: 16 }}>{event.title}</Text>
            <Muted>
              {formatDate(event.starts_on, locale, unknown)} · {event.place_name}
            </Muted>
            <Muted>{t('events.organizer', { name: event.organizer_name })}</Muted>
            <Text
              accessibilityRole="link"
              onPress={() => link.open(event.official_url)}
              style={{ color: palette.brand, textDecorationLine: 'underline', fontWeight: '600' }}
            >
              {t('events.official')}
            </Text>
            <View style={kitStyles.wrap}>
              <SecondaryButton
                label={t('admin.approveEvent')}
                disabled={update.isPending}
                onPress={() => update.mutate({ id: event.id, status: 'approved' })}
              />
              <SecondaryButton
                label={t('admin.rejectEvent')}
                tone="danger"
                disabled={update.isPending}
                onPress={() => update.mutate({ id: event.id, status: 'rejected' })}
              />
            </View>
          </Card>
        ))
      )}
      {update.isError ? <ErrorView error={update.error} /> : null}
    </Section>
  );
}

function Admin(): ReactNode {
  const t = useTranslations('mobile-more');
  const { locale } = usePreferences();
  const me = useMe();
  const link = useOpenLink();
  const roles = me.data?.roles.map((entry) => entry.role) ?? [];
  if (!hasAdminAccess(roles)) return <Empty title={t('admin.noAccess')} />;
  // Moderators and editors see what their role may decide; the server refuses the rest (403),
  // and that refusal is shown as an error, never as success.
  const isAdmin = roles.includes('admin');
  const moderator = isAdmin || roles.includes('moderator');
  const editor = isAdmin || roles.includes('editor') || roles.includes('park_admin');
  return (
    <Screen>
      <Intro>{t('admin.intro')}</Intro>
      <PrimaryButton label={t('admin.openWeb')} onPress={() => link.open(webUrl('/admin', locale))} />
      {moderator ? <Moderation /> : null}
      {editor ? <MarkingReports /> : null}
      {isAdmin ? <FeedbackNotes /> : null}
      {editor ? <PendingEvents /> : null}
    </Screen>
  );
}

export function AdminScreen(): ReactNode {
  return (
    <RequireLogin>
      <Admin />
    </RequireLogin>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  preview: { width: '100%', height: 180, borderRadius: 12 },
});
