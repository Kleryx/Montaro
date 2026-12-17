import { useRouter } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import {
  Badge,
  Card,
  CardTitle,
  Chip,
  ChipRow,
  Empty,
  Intro,
  Muted,
  Screen,
  SearchField,
} from '@/components/kit';
import { Text } from '@/components/ui/Text';
import { MARKING_FILL, MarkingPlate } from '@/features/map/MarkingBadge';
import { useOpenLink } from '@/features/more/content-screens';
import { formatDate } from '@/features/more/format';
import { usePreferences } from '@/providers/preferences';

import { allGuides, type Block, GUIDE_CATEGORIES, inline, readGuide } from './content';

/** The guides of `content/ghiduri`, the same texts as the web's „Învață” (#1483). */
export function LearnScreen(): ReactNode {
  const t = useTranslations('mobile-more');
  const { locale } = usePreferences();
  const router = useRouter();
  const [category, setCategory] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const guides = useMemo(() => allGuides(locale), [locale]);
  const needle = q.trim().toLocaleLowerCase();
  const shown = guides.filter(
    (guide) =>
      (category === null || guide.category === category) &&
      (needle === '' ||
        guide.title.toLocaleLowerCase().includes(needle) ||
        guide.description.toLocaleLowerCase().includes(needle)),
  );
  return (
    <Screen>
      <Intro>{t('learn.intro')}</Intro>
      <SearchField value={q} onChangeText={setQ} placeholder={t('learn.search')} />
      <ChipRow>
        <Chip label={t('learn.all')} selected={category === null} onPress={() => setCategory(null)} />
        {GUIDE_CATEGORIES.map((key) => (
          <Chip
            key={key}
            label={t(`learn.category.${key}`)}
            count={guides.filter((guide) => guide.category === key).length}
            selected={category === key}
            onPress={() => setCategory(category === key ? null : key)}
          />
        ))}
      </ChipRow>
      {shown.length === 0 ? (
        <Empty title={t('learn.empty')} />
      ) : (
        shown.map((guide) => (
          <Card key={guide.slug} onPress={() => router.push(`/learn/${guide.slug}` as never)} label={guide.title}>
            <View style={styles.badges}>
              {(GUIDE_CATEGORIES as readonly string[]).includes(guide.category) ? (
                <Badge label={t(`learn.category.${guide.category}`)} tone="accent" />
              ) : null}
              {guide.reviewedBy ? null : <Badge label={t('learn.draft')} tone="yellow" />}
            </View>
            <CardTitle>{guide.title}</CardTitle>
            <Muted numberOfLines={3}>{guide.description}</Muted>
          </Card>
        ))
      )}
    </Screen>
  );
}

function Rich({ text, style }: { text: string; style?: object }): ReactNode {
  const { palette } = usePreferences();
  const router = useRouter();
  const link = useOpenLink();
  const open = (url: string) => {
    // Links between guides (`/learn/x`) stay in the app; the others open in the browser.
    const inside = url.match(/^\/(?:(?:ro|en)\/)?learn\/([a-z0-9-]+)/);
    if (inside) router.push(`/learn/${inside[1]}` as never);
    else if (/^https?:\/\//.test(url)) link.open(url);
  };
  return (
    <Text style={[styles.body, { color: palette.text }, style]}>
      {inline(text).map((part, index) =>
        part.kind === 'bold' ? (
          <Text key={index} style={styles.bold}>
            {part.text}
          </Text>
        ) : part.kind === 'link' ? (
          <Text
            key={index}
            accessibilityRole="link"
            onPress={() => open(part.url)}
            style={{ color: palette.brand, textDecorationLine: 'underline', fontWeight: '600' }}
          >
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </Text>
  );
}

function Marking({ color, shape }: { color: string; shape: string }): ReactNode {
  const t = useTranslations('mobile-explore');
  const { palette } = usePreferences();
  const masculine = shape === 'triangle' || shape === 'dot';
  const colorKey = `card.${masculine ? 'colorsMasculine' : 'colors'}.${color}`;
  const colorName = t.has(colorKey) ? t(colorKey) : color;
  const label = t.has(`card.markingShapes.${shape}`) ? t(`card.markingShapes.${shape}`, { color: colorName }) : colorName;
  return (
    <View style={[styles.marking, { backgroundColor: palette['surface-muted'] }]} accessibilityLabel={label}>
      <MarkingPlate shape={shape} fill={MARKING_FILL[color] ?? MARKING_FILL.other} size={36} />
      <Text style={[styles.markingText, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

function BlockView({ block }: { block: Block }): ReactNode {
  const { palette } = usePreferences();
  switch (block.kind) {
    case 'heading':
      return (
        <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>
          {block.text}
        </Text>
      );
    case 'paragraph':
      return <Rich text={block.text} />;
    case 'list':
      return (
        <View style={styles.list}>
          {block.items.map((item, index) => (
            <View key={index} style={styles.listItem}>
              <Text style={[styles.bullet, { color: palette.brand }]}>{block.ordered ? `${index + 1}.` : '•'}</Text>
              <View style={styles.flex}>
                <Rich text={item} />
              </View>
            </View>
          ))}
        </View>
      );
    case 'marking':
      return <Marking color={block.color} shape={block.shape} />;
  }
}

export function GuideScreen({ slug }: { slug: string }): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const link = useOpenLink();
  const guide = useMemo(() => readGuide(slug, locale), [slug, locale]);
  if (!guide) return <Empty title={t('learn.empty')} />;
  return (
    <Screen>
      {(GUIDE_CATEGORIES as readonly string[]).includes(guide.category) ? (
        <Badge label={t(`learn.category.${guide.category}`)} tone="accent" />
      ) : null}
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {guide.title}
      </Text>
      <Text style={[styles.lead, { color: palette['text-muted'] }]}>{guide.description}</Text>
      {guide.reviewedBy ? (
        <Muted>{t('learn.reviewed', { by: guide.reviewedBy, date: formatDate(guide.reviewedAt, locale, t('state.unknown')) })}</Muted>
      ) : (
        <Card style={{ borderColor: palette.warning, borderLeftWidth: 4 }}>
          <Text style={[styles.bold, { color: palette.text }]}>{t('learn.draft')}</Text>
          <Muted>{t('learn.draftText')}</Muted>
        </Card>
      )}
      {guide.blocks.map((block, index) => (
        <BlockView key={index} block={block} />
      ))}
      {guide.sources.length > 0 ? (
        <Card>
          <Text style={[styles.heading, { color: palette.text, marginTop: 0 }]}>{t('learn.sources')}</Text>
          {guide.sources.map((source) => (
            <Text
              key={source.url}
              accessibilityRole="link"
              onPress={() => link.open(source.url)}
              style={[styles.source, { color: palette.brand }]}
            >
              {source.title}
            </Text>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  title: { fontSize: 26, fontWeight: '700', lineHeight: 32 },
  lead: { fontSize: 17, lineHeight: 24 },
  heading: { fontSize: 20, fontWeight: '700', lineHeight: 26, marginTop: 8 },
  body: { fontSize: 16, lineHeight: 24 },
  bold: { fontWeight: '700' },
  list: { gap: 6 },
  listItem: { flexDirection: 'row', gap: 8 },
  bullet: { fontSize: 16, lineHeight: 24, fontWeight: '700', minWidth: 18 },
  flex: { flex: 1 },
  marking: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, padding: 10, alignSelf: 'flex-start' },
  markingText: { fontSize: 16, fontWeight: '600' },
  source: { fontSize: 15, lineHeight: 22, textDecorationLine: 'underline', paddingVertical: 6 },
});
