import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { FlatList, Image, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import {
  Avatar,
  Card,
  Chip,
  ChipRow,
  Empty,
  ErrorView,
  kitStyles,
  Loading,
  Muted,
  RequireLogin,
  Screen,
  SecondaryButton,
  Segmented,
} from '@/components/kit';
import { Text, TextInput } from '@/components/ui/Text';
import { useMe } from '@/features/auth';
import { useDeviceInsets } from '@/lib/insets';
import { usePreferences } from '@/providers/preferences';

import {
  type Conversation,
  FEED_SCOPES,
  type FeedScope,
  fetchConversations,
  fetchFeed,
  fetchFriends,
  fetchMessages,
  markConversationRead,
  type Post,
  sendMessage,
} from './api';
import { formatAgo, formatDate } from './format';

type Section = 'feed' | 'friends' | 'messages';

function Segments({ value, onChange }: { value: Section; onChange(next: Section): void }): ReactNode {
  const t = useTranslations('mobile-more');
  const options = (['feed', 'friends', 'messages'] as const).map((section) => ({
    value: section,
    label: t(`community.${section}`),
  }));
  return <Segmented options={options} value={value} onChange={onChange} />;
}

function PostCard({ post }: { post: Post }): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const photo = post.photos[0]?.urls?.medium_1024 ?? post.photos[0]?.urls?.thumb_400 ?? null;
  const reactions = Object.values(post.reaction_counts ?? {}).reduce((sum, value) => sum + value, 0);
  return (
    <Card>
      <View style={kitStyles.row}>
        <Avatar name={post.author.display_name} uri={post.author.avatar} />
        <View style={styles.flex}>
          <Text style={[styles.name, { color: palette.text }]}>{post.author.display_name}</Text>
          <Muted>{formatAgo(post.created_at, locale, t('state.unknown'))}</Muted>
        </View>
      </View>
      {post.text ? <Text style={[styles.postText, { color: palette.text }]}>{post.text}</Text> : null}
      {photo ? <Image source={{ uri: photo }} style={styles.photo} accessibilityIgnoresInvertColors /> : null}
      <View style={kitStyles.stats}>
        <Muted>{t('community.reactions', { count: reactions })}</Muted>
        <Muted>{t('community.comments', { count: post.comment_count ?? 0 })}</Muted>
      </View>
    </Card>
  );
}

function Feed({ header }: { header: ReactNode }): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette } = usePreferences();
  const [scope, setScope] = useState<FeedScope>('for_you');
  const feed = useInfiniteQuery({
    queryKey: ['community-feed', scope],
    queryFn: ({ pageParam, signal }) => fetchFeed(scope, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const items = feed.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <FlatList
      data={items}
      keyExtractor={(post) => post.id}
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.list}
      onRefresh={() => void feed.refetch()}
      refreshing={feed.isRefetching}
      ListHeaderComponent={
        <View style={styles.head}>
          {header}
          <ChipRow>
            {FEED_SCOPES.map((key) => (
              <Chip key={key} label={t(`community.scope.${key}`)} selected={scope === key} onPress={() => setScope(key)} />
            ))}
          </ChipRow>
          {scope === 'nearby' ? <Muted>{t('community.nearbyNoLocation')}</Muted> : null}
          {feed.isPending ? <Loading /> : null}
          {feed.isError ? <ErrorView error={feed.error} onRetry={() => void feed.refetch()} /> : null}
          {!feed.isPending && !feed.isError && items.length === 0 ? (
            <Empty title={t('community.feedEmpty')} body={t('community.feedEmptyBody')} />
          ) : null}
        </View>
      }
      renderItem={({ item }) => <PostCard post={item} />}
      ItemSeparatorComponent={() => <View style={styles.gap} />}
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
      }}
      ListFooterComponent={feed.isFetchingNextPage ? <Loading /> : null}
    />
  );
}

function Friends({ header }: { header: ReactNode }): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const friends = useQuery({ queryKey: ['community-friends'], queryFn: ({ signal }) => fetchFriends(signal) });
  const items = friends.data?.items ?? [];
  return (
    <Screen onRefresh={() => void friends.refetch()} refreshing={friends.isRefetching}>
      {header}
      {friends.isPending ? (
        <Loading />
      ) : friends.isError ? (
        <ErrorView error={friends.error} onRetry={() => void friends.refetch()} />
      ) : items.length === 0 ? (
        <Empty title={t('community.friendsEmpty')} body={t('community.friendsEmptyBody')} />
      ) : (
        items.map((friend) => (
          <Card key={friend.user.id}>
            <View style={kitStyles.row}>
              <Avatar name={friend.user.display_name} uri={friend.user.avatar} size={44} />
              <View style={styles.flex}>
                <Text style={[styles.name, { color: palette.text }]}>{friend.user.display_name}</Text>
                {friend.handle ? <Muted>@{friend.handle}</Muted> : null}
                {friend.since ? (
                  <Muted>{t('community.since', { date: formatDate(friend.since, locale, t('state.unknown')) })}</Muted>
                ) : null}
              </View>
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

function conversationTitle(conversation: Conversation, myId: string | undefined, fallback: string): string {
  if (conversation.title) return conversation.title;
  const others = conversation.members.filter((member) => member.id !== myId);
  return others.map((member) => member.display_name).join(', ') || fallback;
}

function isUnread(conversation: Conversation): boolean {
  return typeof conversation.unread === 'number' ? conversation.unread > 0 : conversation.unread === true;
}

function Conversations({ header }: { header: ReactNode }): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const me = useMe();
  const list = useQuery({ queryKey: ['community-conversations'], queryFn: ({ signal }) => fetchConversations(signal) });
  const items = list.data?.items ?? [];
  return (
    <Screen onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {header}
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorView error={list.error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <Empty title={t('community.messagesEmpty')} body={t('community.messagesEmptyBody')} />
      ) : (
        items.map((conversation) => {
          const title = conversationTitle(conversation, me.data?.id, t('community.group'));
          const unread = isUnread(conversation);
          const other = conversation.members.find((member) => member.id !== me.data?.id);
          return (
            <Card
              key={conversation.id}
              label={unread ? `${title}, ${t('community.unread')}` : title}
              onPress={() =>
                router.push({ pathname: '/community/[id]', params: { id: conversation.id, title } } as never)
              }
            >
              <View style={kitStyles.row}>
                <Avatar name={title} uri={other?.avatar ?? null} size={44} />
                <View style={styles.flex}>
                  <Text style={[styles.name, { color: palette.text, fontWeight: unread ? '800' : '600' }]} numberOfLines={1}>
                    {title}
                  </Text>
                  <Muted numberOfLines={1}>{conversation.last_message?.text ?? t('community.noMessages')}</Muted>
                </View>
                <View style={styles.meta}>
                  {conversation.last_message ? (
                    <Muted>{formatAgo(conversation.last_message.created_at, locale, '')}</Muted>
                  ) : null}
                  {unread ? <View style={[styles.dot, { backgroundColor: palette.accent }]} /> : null}
                </View>
              </View>
            </Card>
          );
        })
      )}
    </Screen>
  );
}

function Community(): ReactNode {
  const [section, setSection] = useState<Section>('feed');
  const header = <Segments value={section} onChange={setSection} />;
  if (section === 'feed') return <Feed header={header} />;
  if (section === 'friends') return <Friends header={header} />;
  return <Conversations header={header} />;
}

export function CommunityScreen(): ReactNode {
  return (
    <RequireLogin>
      <Community />
    </RequireLogin>
  );
}

// ── O conversație ────────────────────────────────────────────────────────────────────────────

function Chat({ id }: { id: string }): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const insets = useDeviceInsets();
  const me = useMe();
  const client = useQueryClient();
  const [text, setText] = useState('');
  const messages = useQuery({
    queryKey: ['community-messages', id],
    queryFn: ({ signal }) => fetchMessages(id, signal),
    refetchInterval: 15000,
  });
  useEffect(() => {
    markConversationRead(id)
      .then(() => client.invalidateQueries({ queryKey: ['community-conversations'] }))
      .catch(() => undefined);
  }, [id, client]);
  const send = useMutation({
    mutationFn: (body: string) => sendMessage(id, body),
    onSuccess: () => {
      setText('');
      void client.invalidateQueries({ queryKey: ['community-messages', id] });
      void client.invalidateQueries({ queryKey: ['community-conversations'] });
    },
  });
  // Newest at the bottom, like any chat; the list is inverted so it opens there.
  const items = [...(messages.data?.items ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const body = text.trim();
  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: palette.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      {messages.isPending ? (
        <Loading />
      ) : messages.isError ? (
        <View style={styles.list}>
          <ErrorView error={messages.error} onRetry={() => void messages.refetch()} />
        </View>
      ) : (
        <FlatList
          inverted
          data={items}
          keyExtractor={(message) => message.id}
          contentContainerStyle={styles.chat}
          ListEmptyComponent={<Muted style={styles.center}>{t('community.noMessages')}</Muted>}
          renderItem={({ item }) => {
            const mine = item.author?.id === me.data?.id;
            return (
              <View style={[styles.bubbleRow, mine ? styles.right : styles.left]}>
                <View
                  style={[
                    styles.bubble,
                    mine
                      ? { backgroundColor: palette.accent }
                      : { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1 },
                  ]}
                >
                  {!mine && item.author ? (
                    <Text style={[styles.author, { color: palette.brand }]}>{item.author.display_name}</Text>
                  ) : null}
                  <Text style={{ color: mine ? palette['on-accent'] : palette.text, fontSize: 16, lineHeight: 22 }}>
                    {item.text ?? ''}
                  </Text>
                  <Text style={[styles.time, { color: mine ? palette['on-accent'] : palette['text-muted'] }]}>
                    {formatAgo(item.created_at, locale, '')}
                  </Text>
                </View>
              </View>
            );
          }}
        />
      )}
      {send.isError ? (
        <Text accessibilityRole="alert" style={[styles.failed, { color: palette['critical-text'] }]}>
          ⚠ {t('community.sendFailed')}
        </Text>
      ) : null}
      <View
        style={[
          styles.composer,
          { borderTopColor: palette.border, backgroundColor: palette.surface, paddingBottom: Math.max(insets.bottom, 10) },
        ]}
      >
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={t('community.messagePlaceholder')}
          placeholderTextColor={palette['text-muted']}
          multiline
          accessibilityLabel={t('community.messagePlaceholder')}
          style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.bg }]}
        />
        <SecondaryButton
          label={t('community.send')}
          disabled={body === '' || send.isPending}
          onPress={() => send.mutate(body)}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

export function ConversationScreen({ id }: { id: string }): ReactNode {
  return (
    <RequireLogin>
      <Chat id={id} />
    </RequireLogin>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: 16, paddingBottom: 40 },
  head: { gap: 12, marginBottom: 12 },
  gap: { height: 10 },
  name: { fontSize: 16, fontWeight: '700' },
  postText: { fontSize: 16, lineHeight: 23 },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 12 },
  meta: { alignItems: 'flex-end', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  chat: { padding: 12, gap: 6 },
  center: { textAlign: 'center', padding: 24 },
  bubbleRow: { flexDirection: 'row' },
  left: { justifyContent: 'flex-start' },
  right: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '80%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, gap: 2 },
  author: { fontSize: 13, fontWeight: '700' },
  time: { fontSize: 11, opacity: 0.8, alignSelf: 'flex-end' },
  failed: { paddingHorizontal: 16, paddingVertical: 6, fontWeight: '600' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 10, borderTopWidth: 1 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderWidth: 1, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
});
