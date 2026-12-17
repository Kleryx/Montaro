import { radii } from '@montaro/tokens';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Path, SvgXml } from 'react-native-svg';
import { useTranslations } from 'use-intl';

import { AVATAR_SVG } from '@/components/avatars';
import { SearchIcon } from '@/components/ui/icons';
import { Text, TextInput } from '@/components/ui/Text';
import { useMe } from '@/features/auth/session';
import { ApiError } from '@/lib/api';
import { usePreferences } from '@/providers/preferences';

/**
 * The building blocks of the screens added for parity with the web (#1483): the same card radius,
 * borders and lime accent as the web's components, in both themes.
 */

/** A scrolling page with the usual padding; pull-to-refresh when `onRefresh` is given. */
export function Screen({
  children,
  onRefresh,
  refreshing = false,
  contentStyle,
}: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={[styles.screen, contentStyle]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.text} />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

/** A short line under the screen title: what the page is for. */
export function Intro({ children }: { children: ReactNode }): ReactNode {
  const { palette } = usePreferences();
  return <Text style={[styles.intro, { color: palette['text-muted'] }]}>{children}</Text>;
}

export function Heading({ children }: { children: ReactNode }): ReactNode {
  const { palette } = usePreferences();
  return (
    <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>
      {children}
    </Text>
  );
}

export function Muted({
  children,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  style?: StyleProp<import('react-native').TextStyle>;
  numberOfLines?: number;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Text numberOfLines={numberOfLines} style={[styles.muted, { color: palette['text-muted'] }, style]}>
      {children}
    </Text>
  );
}

/** A card like the web's (`radii.card`, 1 px border); pressable when `onPress` is given. */
export function Card({
  children,
  onPress,
  label,
  style,
}: {
  children: ReactNode;
  onPress?: () => void;
  label?: string;
  style?: StyleProp<ViewStyle>;
}): ReactNode {
  const { palette } = usePreferences();
  const base = [styles.card, { backgroundColor: palette.surface, borderColor: palette.border }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [base, pressed && { backgroundColor: palette['surface-muted'] }]}
    >
      {children}
    </Pressable>
  );
}

export function CardTitle({ children, lines = 2 }: { children: ReactNode; lines?: number }): ReactNode {
  const { palette } = usePreferences();
  return (
    <Text numberOfLines={lines} style={[styles.cardTitle, { color: palette.text }]}>
      {children}
    </Text>
  );
}

/** A filter chip: lime when selected, an outline otherwise (the web's `Chip`). */
export function Chip({
  label,
  selected = false,
  onPress,
  icon,
  count,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: (color: string) => ReactNode;
  count?: number | null;
}): ReactNode {
  const { palette } = usePreferences();
  const color = selected ? palette['on-accent'] : palette.text;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={onPress ? { selected } : undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? palette.accent : pressed ? palette['surface-muted'] : palette.surface,
          borderColor: selected ? palette.accent : palette.border,
        },
      ]}
    >
      {icon ? icon(color) : null}
      <Text style={[styles.chipText, { color }]}>{label}</Text>
      {count != null ? (
        <Text style={[styles.chipCount, { color: selected ? palette['on-accent'] : palette['text-muted'] }]}>
          {count}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Chips in one line that scrolls sideways, as the web's filter rows on a phone. */
export function ChipRow({ children }: { children: ReactNode }): ReactNode {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chipRow}
      style={styles.chipRowOuter}
    >
      {children}
    </ScrollView>
  );
}

/** A small label with a coloured dot (difficulty, status). */
export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'green' | 'yellow' | 'red' | 'blue' | 'accent';
}): ReactNode {
  const { palette } = usePreferences();
  const dot =
    tone === 'green'
      ? palette['mark-green']
      : tone === 'yellow'
        ? palette['mark-yellow']
        : tone === 'red'
          ? palette['mark-red']
          : tone === 'blue'
            ? palette['mark-blue']
            : tone === 'accent'
              ? palette.accent
              : palette['text-muted'];
  return (
    <View style={[styles.badge, { backgroundColor: palette['surface-muted'] }]}>
      <View style={[styles.badgeDot, { backgroundColor: dot }]} />
      <Text style={[styles.badgeText, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

export function SearchField({
  value,
  onChangeText,
  placeholder,
  onSubmit,
}: {
  value: string;
  onChangeText(text: string): void;
  placeholder: string;
  onSubmit?: () => void;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={[styles.search, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <SearchIcon color={palette['text-muted']} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette['text-muted']}
        accessibilityLabel={placeholder}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        style={[styles.searchInput, { color: palette.text }]}
      />
    </View>
  );
}

/** A round icon button (44 dp), as the web's icon actions. */
export function IconButton({
  label,
  onPress,
  children,
  active = false,
  disabled = false,
}: {
  label: string;
  onPress(): void;
  children: (color: string) => ReactNode;
  active?: boolean;
  disabled?: boolean;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        {
          backgroundColor: active ? palette.accent : pressed ? palette['surface-muted'] : palette.surface,
          borderColor: active ? palette.accent : palette.border,
          transform: [{ scale: pressed ? 0.92 : 1 }],
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      {children(active ? palette['on-accent'] : palette.text)}
    </Pressable>
  );
}

/** A big number with its label, as the web's stat tiles. */
export function Stat({ label, value }: { label: string; value: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statLabel, { color: palette['text-muted'] }]}>{label}</Text>
      <Text style={[styles.statValue, { color: palette.text }]}>{value}</Text>
    </View>
  );
}

export function Loading(): ReactNode {
  const { palette } = usePreferences();
  const t = useTranslations('mobile-more');
  return (
    <View style={styles.center} accessibilityLabel={t('state.loading')} accessible>
      <ActivityIndicator color={palette.text} />
    </View>
  );
}

/** An empty list: says so, with an optional next step. */
export function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={[styles.empty, { borderColor: palette.border, backgroundColor: palette.surface }]}>
      <Svg width={64} height={40} viewBox="0 0 64 40" accessible={false}>
        <Path d="M2 38 22 10l10 13 8-9 22 24z" fill={palette['surface-muted']} />
        <Path d="M22 10l6 8-6-2-5 4z" fill={palette['border-strong']} />
        <Circle cx="52" cy="8" r="5" fill={palette.accent} />
      </Svg>
      <Text style={[styles.emptyTitle, { color: palette.text }]}>{title}</Text>
      {body ? <Muted style={styles.centerText}>{body}</Muted> : null}
      {action}
    </View>
  );
}

/** What failed, in words, and a way to try again: never a false success. */
export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette } = usePreferences();
  const code = error instanceof ApiError ? error.code : 'unknown';
  const message =
    code === 'network_error'
      ? t('state.network')
      : code === 'unauthorized'
        ? t('state.unauthorized')
        : code === 'forbidden'
          ? t('state.forbidden')
          : t('state.error');
  return (
    <View
      accessibilityRole="alert"
      style={[styles.error, { borderColor: palette['critical-text'], backgroundColor: palette.surface }]}
    >
      <Text style={{ color: palette['critical-text'], fontWeight: '600' }}>⚠ {message}</Text>
      {onRetry ? (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
          <Text style={{ color: palette.text, textDecorationLine: 'underline', fontWeight: '600' }}>
            {t('state.retry')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Shows `children` only to a signed-in user; otherwise a card that leads to the login. */
export function RequireLogin({ children, reason }: { children: ReactNode; reason?: string }): ReactNode {
  const me = useMe();
  const t = useTranslations('mobile-more');
  const router = useRouter();
  const { palette } = usePreferences();
  if (me.isPending) return <Loading />;
  if (me.data) return children;
  return (
    <Empty
      title={t('login.title')}
      body={reason ?? t('login.body')}
      action={
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/login')}
          style={[styles.primary, { backgroundColor: palette.accent }]}
        >
          <Text style={{ color: palette['on-accent'], fontWeight: '700', fontSize: 16 }}>
            {t('login.action')}
          </Text>
        </Pressable>
      }
    />
  );
}

/** A full-width lime button (the web's primary). */
export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  busy = false,
}: {
  label: string;
  onPress(): void;
  disabled?: boolean;
  busy?: boolean;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primary,
        { backgroundColor: palette.accent, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
      ]}
    >
      {busy ? <ActivityIndicator color={palette['on-accent']} /> : null}
      <Text style={{ color: palette['on-accent'], fontWeight: '700', fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}

/** An outline button in the brand colour (the web's secondary). */
export function SecondaryButton({
  label,
  onPress,
  disabled = false,
  tone = 'brand',
}: {
  label: string;
  onPress(): void;
  disabled?: boolean;
  tone?: 'brand' | 'danger';
}): ReactNode {
  const { palette } = usePreferences();
  const color = tone === 'danger' ? palette['critical-text'] : palette.brand;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondary,
        { borderColor: color, opacity: disabled ? 0.5 : 1 },
        pressed && { backgroundColor: palette['surface-muted'] },
      ]}
    >
      <Text style={{ color, fontWeight: '600', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

/**
 * A round picture of a person: one of Muntaro's drawings (the API sends its id, e.g. `04-capra`),
 * a picture from a link, or their initial when there is none.
 */
export function Avatar({ name, uri, size = 36 }: { name: string; uri?: string | null; size?: number }): ReactNode {
  const { palette } = usePreferences();
  const style = { width: size, height: size, borderRadius: size / 2 };
  const drawing = uri ? AVATAR_SVG[uri] : undefined;
  if (drawing) return <SvgXml xml={drawing} width={size} height={size} accessibilityLabel={name} />;
  if (uri && /^https?:\/\//.test(uri)) {
    return <Image source={{ uri }} style={style} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[style, styles.avatar, { backgroundColor: palette['surface-muted'] }]}>
      <Text style={{ color: palette.text, fontWeight: '700', fontSize: size * 0.42 }}>
        {name.trim().charAt(0).toUpperCase() || '?'}
      </Text>
    </View>
  );
}

/** A row of label and value, for detail pages. */
/** A row of two to four tabs (Trasee / Vârfuri / Ture…): one is always on. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange(next: T): void;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <View accessibilityRole="tablist" style={[styles.segments, { backgroundColor: palette['surface-muted'] }]}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, on && { backgroundColor: palette.surface, borderColor: palette.border }]}
          >
            <Text style={{ color: on ? palette.text : palette['text-muted'], fontWeight: on ? '700' : '600', fontSize: 15 }}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function InfoRow({ label, value }: { label: string; value: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={[styles.infoRow, { borderBottomColor: palette.border }]}>
      <Text style={{ color: palette['text-muted'], fontSize: 14 }}>{label}</Text>
      <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600', flexShrink: 1, textAlign: 'right' }}>
        {value}
      </Text>
    </View>
  );
}

export const kitStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  gap: { gap: 12 },
});

const styles = StyleSheet.create({
  screen: { padding: 16, paddingBottom: 40, gap: 14 },
  intro: { fontSize: 15, lineHeight: 21 },
  heading: { fontSize: 18, fontWeight: '700', marginTop: 4 },
  muted: { fontSize: 14, lineHeight: 19 },
  card: { borderWidth: 1, borderRadius: radii.card, padding: 14, gap: 8, overflow: 'hidden' },
  cardTitle: { fontSize: 17, fontWeight: '700', lineHeight: 22 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
  },
  chipText: { fontSize: 14, fontWeight: '600' },
  chipCount: { fontSize: 13, fontWeight: '600' },
  chipRowOuter: { marginHorizontal: -16, flexGrow: 0 },
  chipRow: { gap: 8, paddingHorizontal: 16 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  badgeDot: { width: 8, height: 8, borderRadius: 4 },
  badgeText: { fontSize: 13, fontWeight: '600' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: radii.control,
  },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 10 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stat: { gap: 2, minWidth: 72 },
  statLabel: { fontSize: 13 },
  statValue: { fontSize: 18, fontWeight: '700' },
  center: { padding: 32, alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  empty: {
    borderWidth: 1,
    borderRadius: radii.card,
    padding: 24,
    gap: 10,
    alignItems: 'center',
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  error: { borderWidth: 1, borderRadius: radii.card, padding: 14, gap: 6 },
  retry: { minHeight: 44, justifyContent: 'center' },
  primary: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    alignSelf: 'stretch',
  },
  secondary: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: radii.control,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  segments: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4 },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
