import { markingLabel } from '@montaro/geo';
import { useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useFormatter, useTranslations } from 'use-intl';

import { MarkingBadge } from '@/features/map/MarkingBadge';
import { usePreferences } from '@/providers/preferences';

import type { TrailDetail } from './api';
import { formatLength, parseDate, splitDuration } from './format';
import { ExternalLink, Notice, Section, TOUCH_MIN } from './ui';

const SAC_SCALES = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'];
export const DESCRIPTION_LIMIT = 600;

function Fact({ label, value }: { label: string; value: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.factLabel, { color: palette['text-muted'] }]}>{label}</Text>
      <Text style={[styles.factValue, { color: palette.text }]}>{value}</Text>
    </View>
  );
}

export function TrailHeader({ trail }: { trail: TrailDetail }): ReactNode {
  const t = useTranslations('mobile-trail');
  const { palette, locale } = usePreferences();
  const zones = trail.areas.map((area) => area.name).filter((name): name is string => !!name);
  const route = [trail.from_name, trail.to_name].filter(Boolean).join(' → ');
  return (
    <View style={styles.header}>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {trail.name}
      </Text>
      {route ? <Text style={[styles.muted, { color: palette['text-muted'] }]}>{route}</Text> : null}
      <MarkingBadge
        shape={trail.marking?.shape ?? 'unknown'}
        color={trail.marking?.color ?? 'unknown'}
        label={markingLabel(trail.marking, locale)}
        textColor={palette.text}
      />
      {trail.ref ? (
        <Text style={[styles.muted, { color: palette['text-muted'] }]}>
          {t('header.ref', { ref: trail.ref })}
        </Text>
      ) : null}
      <Text style={[styles.muted, { color: palette['text-muted'] }]}>
        {t('header.zones')}: {zones.length > 0 ? zones.join(', ') : t('unknown')}
      </Text>
    </View>
  );
}

/** Every figure the API does not know is shown as "unknown", never as zero. */
export function TrailStats({ trail }: { trail: TrailDetail }): ReactNode {
  const t = useTranslations('mobile-trail');
  const format = useFormatter();
  const { palette } = usePreferences();
  const unknown = t('unknown');
  const number = (value: number, options?: Intl.NumberFormatOptions): string =>
    format.number(value, options);
  const meters = (value: number | null): string =>
    value === null ? unknown : t('stats.meters', { value: number(Math.round(value)) });
  const duration = trail.duration_s === null ? null : splitDuration(trail.duration_s);
  const sac = trail.sac_scale_max !== null && SAC_SCALES.includes(trail.sac_scale_max);
  return (
    <Section title={t('stats.title')}>
      <View style={styles.facts}>
        <Fact
          label={t('stats.length')}
          value={trail.length_m === null ? unknown : formatLength(trail.length_m, t, number)}
        />
        <Fact label={t('stats.ascent')} value={meters(trail.ascent_m)} />
        <Fact label={t('stats.descent')} value={meters(trail.descent_m)} />
        <Fact
          label={t('stats.duration')}
          value={duration === null ? unknown : t('stats.durationValue', duration)}
        />
        <Fact
          label={t('stats.effort')}
          value={trail.effort === null ? unknown : t('stats.effortValue', { value: trail.effort })}
        />
        <Fact
          label={t('stats.sac')}
          value={sac && trail.sac_scale_max ? t(`sac.${trail.sac_scale_max}`) : unknown}
        />
        <Fact label={t('stats.minEle')} value={meters(trail.min_ele_m)} />
        <Fact label={t('stats.maxEle')} value={meters(trail.max_ele_m)} />
      </View>
      <Text style={[styles.muted, { color: palette['text-muted'] }]}>{t('stats.durationNote')}</Text>
    </Section>
  );
}

/** Notes about the data: gaps in OpenStreetMap, unknown direction, generated stages. */
export function TrailNotes({ trail }: { trail: TrailDetail }): ReactNode {
  const t = useTranslations('mobile-trail');
  const format = useFormatter();
  const notes: { id: string; text: string }[] = [];
  if (trail.gaps.count > 0) {
    notes.push({
      id: 'gaps',
      text: t('notes.gaps', {
        count: trail.gaps.count,
        length: formatLength(trail.gaps.length_m, t, (value, options) =>
          format.number(value, options),
        ),
      }),
    });
  }
  if (trail.direction_confidence === 'unknown') {
    notes.push({ id: 'direction', text: t('notes.directionUnknown') });
  }
  if (trail.tags.generated_stage === true) {
    notes.push({ id: 'generated', text: t('notes.generatedStage') });
  }
  if (notes.length === 0) return null;
  return (
    <Section title={t('notes.title')}>
      {notes.map((note) => (
        <Notice key={note.id} glyph="ⓘ">
          {note.text}
        </Notice>
      ))}
    </Section>
  );
}

/** The parent trail (for a stage) and the stages (for a parent trail). */
export function TrailRelations({ trail }: { trail: TrailDetail }): ReactNode {
  const t = useTranslations('mobile-trail');
  const format = useFormatter();
  const router = useRouter();
  const { palette } = usePreferences();
  if (!trail.parent && trail.stages.length === 0) return null;
  const open = (slug: string): void => router.push({ pathname: '/trail/[slug]', params: { slug } });
  const link = (label: string, slug: string): ReactNode => (
    <Pressable
      key={slug}
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => open(slug)}
      style={styles.relation}
    >
      <Text style={[styles.relationText, { color: palette.text }]}>{label}</Text>
    </Pressable>
  );
  return (
    <Section title={trail.parent ? t('relations.parentTitle') : t('relations.stagesTitle')}>
      {trail.parent
        ? link(t('relations.parentLink', { name: trail.parent.name }), trail.parent.slug)
        : null}
      {trail.stages.map((stage) =>
        link(
          `${
            stage.stage_number === null
              ? stage.name
              : t('relations.stage', { number: stage.stage_number, name: stage.name })
          } · ${
            stage.length_m === null
              ? t('unknown')
              : formatLength(stage.length_m, t, (value, options) => format.number(value, options))
          }`,
          stage.slug,
        ),
      )}
    </Section>
  );
}

const CATEGORIES = [
  'peak',
  'saddle',
  'alpine_hut',
  'wilderness_hut',
  'shelter',
  'camp_site',
  'spring',
  'drinking_water',
  'viewpoint',
  'waterfall',
  'cave_entrance',
  'lake',
  'parking',
  'bus_stop',
];

/** Places along the trail in order of distance from the start, numbered like the map markers. */
export function PoiList({ trail }: { trail: TrailDetail }): ReactNode {
  const t = useTranslations('mobile-trail');
  const format = useFormatter();
  const { palette } = usePreferences();
  if (trail.pois.length === 0) return null;
  const pois = [...trail.pois].sort((a, b) => a.distance_along_m - b.distance_along_m);
  return (
    <Section title={t('pois.title')}>
      {pois.map((poi) => {
        const category = t(`pois.category.${CATEGORIES.includes(poi.category) ? poi.category : 'other'}`);
        const distance = t('pois.fromStart', {
          distance: formatLength(poi.distance_along_m, t, (value, options) =>
            format.number(value, options),
          ),
        });
        const altitude = `${t('pois.altitude')}: ${
          poi.ele_m === null ? t('unknown') : t('stats.meters', { value: format.number(Math.round(poi.ele_m)) })
        }`;
        // A place without a name is shown by its kind („Izvor”), not as „necunoscut” (#1354).
        const title = poi.name ?? category;
        const details = [poi.name ? category : null, distance, altitude].filter(Boolean).join(' · ');
        return (
          <View
            key={poi.id}
            accessible
            accessibilityLabel={`${title}. ${details}`}
            style={[styles.poi, { borderColor: palette.border }]}
          >
            <Text style={[styles.poiName, { color: palette.text }]}>{title}</Text>
            <Text style={[styles.muted, { color: palette['text-muted'] }]}>{details}</Text>
          </View>
        );
      })}
    </Section>
  );
}

/** The OpenStreetMap description as plain text: the first 600 characters, then "More". */
export function TrailDescription({ trail }: { trail: TrailDetail }): ReactNode {
  const t = useTranslations('mobile-trail');
  const { palette } = usePreferences();
  const [expanded, setExpanded] = useState(false);
  const text = trail.description?.trim();
  if (!text) return null;
  const long = text.length > DESCRIPTION_LIMIT;
  const shown = long && !expanded ? `${text.slice(0, DESCRIPTION_LIMIT).trimEnd()}…` : text;
  return (
    <Section title={t('description.title')}>
      <Text style={[styles.body, { color: palette.text }]}>{shown}</Text>
      {long && !expanded ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('description.more')}
          onPress={() => setExpanded(true)}
          style={styles.relation}
        >
          <Text style={[styles.relationText, { color: palette.text }]}>
            {t('description.more')}
          </Text>
        </Pressable>
      ) : null}
    </Section>
  );
}

/** Where the data comes from, with the attribution that the licences require. */
export function TrailSource({ trail }: { trail: TrailDetail }): ReactNode {
  const t = useTranslations('mobile-trail');
  const format = useFormatter();
  const { palette } = usePreferences();
  const date = (value: string | null): string => {
    const parsed = parseDate(value);
    return parsed ? format.dateTime(parsed, { dateStyle: 'long' }) : t('unknown');
  };
  const rows: [string, string][] = [
    [t('source.osmObject'), `${trail.source.osm_type} ${trail.source.osm_id}`],
    [t('source.osmTimestamp'), date(trail.source.osm_timestamp)],
    [t('source.importedAt'), date(trail.source.imported_at)],
  ];
  if (trail.operator) rows.push([t('source.operator'), trail.operator]);
  return (
    <Section title={t('source.title')}>
      {rows.map(([label, value]) => (
        <Text key={label} style={[styles.body, { color: palette.text }]}>
          <Text style={{ color: palette['text-muted'] }}>{label}: </Text>
          {value}
        </Text>
      ))}
      {trail.source.osm_url.startsWith('https://') ? (
        <ExternalLink label={t('source.viewOnOsm')} url={trail.source.osm_url} />
      ) : null}
      <View accessibilityLabel={t('source.attribution')}>
        {(trail.attribution.length > 0 ? trail.attribution : [t('source.osmAttribution')]).map(
          (line) => (
            <Text key={line} style={[styles.muted, { color: palette['text-muted'] }]}>
              {line}
            </Text>
          ),
        )}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8 },
  title: { fontSize: 26, fontWeight: '700' },
  muted: { fontSize: 14, lineHeight: 20 },
  body: { fontSize: 16, lineHeight: 23 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  fact: { gap: 2, minWidth: 130 },
  factLabel: { fontSize: 14 },
  factValue: { fontSize: 18, fontWeight: '600' },
  relation: { minHeight: TOUCH_MIN, justifyContent: 'center', alignSelf: 'flex-start' },
  relationText: { fontSize: 16, textDecorationLine: 'underline' },
  poi: { borderBottomWidth: 1, paddingVertical: 8, gap: 2 },
  poiName: { fontSize: 16, fontWeight: '600' },
});
