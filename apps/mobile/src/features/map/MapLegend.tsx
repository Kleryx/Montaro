import { markingLabel, MARKING_COLORS } from '@montaro/geo';
import { getLegendEntries, type LegendEntry } from '@montaro/map-style';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect, SvgXml } from 'react-native-svg';
import { useTranslations } from 'use-intl';

import { Text } from '@/components/ui/Text';
import { usePreferences } from '@/providers/preferences';

import { MarkingBadge } from './MarkingBadge';
import { LAYER_ICON_SVG, POI_ICON_SVG } from './poiIcons';

/**
 * The legend of the map, the same as the web's (`apps/web/src/features/map-layers/Legend.tsx`):
 * markings, trail lines, what the base map draws, the points of interest, parallel trails and the
 * entries of the layers that are on. The texts are the web's (`map-layers`).
 */

const SHAPES = ['stripe', 'cross', 'triangle', 'dot'] as const;
const COLORS = MARKING_COLORS.filter((color) => color !== 'unknown');
/** The shapes are shown in one colour and the colours on one shape. */
const SHAPE_COLOR = 'red';
const COLOR_SHAPE = 'dot';

/** One colour for every trail (`trailLine` of the light theme); the marking colours are on the symbols. */
const TRAIL_LINE = '#7B2D8E';
const LINES = [
  { key: 'trailSolid', dash: undefined },
  { key: 'trailOther', dash: '4 4' },
  { key: 'trailAlternative', dash: '6 4' },
] as const;

const MAP_ROWS = [
  'aerialwaySolid',
  'aerialwayDashed',
  'rail',
  'roadMajor',
  'roadPrimary',
  'roadSecondary',
  'roadMinor',
  'track',
  'path',
  'scree',
  'scrub',
  'wetland',
  'cliff',
  'ridge',
  'water',
  'forest',
  'building',
  'contour',
  'contourIndex',
  'protectedArea',
  'peak',
  'saddle',
] as const;
type MapRow = (typeof MAP_ROWS)[number];

/** Spacing of the `contours` tiles (pipeline: `INTERVAL_M`, `INDEX_INTERVAL_M`). */
const CONTOUR_INTERVAL_M = 20;
const CONTOUR_INDEX_M = 100;

const W = 40;
const H = 16;
const MID = H / 2;
const LINE = `M2 ${MID} H${W - 2}`;

function MapSwatch({ row }: { row: MapRow }): ReactNode {
  const line = (stroke: string, width: number, extra: Record<string, string | number> = {}) => (
    <Path d={LINE} stroke={stroke} strokeWidth={width} fill="none" {...extra} />
  );
  const box = (fill: string, extra: Record<string, string | number> = {}) => (
    <Rect x={2} y={2} width={W - 4} height={H - 4} rx={2} fill={fill} {...extra} />
  );
  let body: ReactNode;
  switch (row) {
    case 'aerialwaySolid':
    case 'aerialwayDashed':
      body = (
        <>
          {line('#4A4036', 1.2, row === 'aerialwayDashed' ? { strokeDasharray: '4 2' } : {})}
          {line('#4A4036', 5, { strokeDasharray: '0.4 5' })}
        </>
      );
      break;
    case 'rail':
      body = (
        <>
          {line('#5A5F5C', 3)}
          {line('#FFFFFF', 1.6, { strokeDasharray: '3 3' })}
        </>
      );
      break;
    case 'roadMajor':
      body = line('#E3A867', 4, { strokeLinecap: 'round' });
      break;
    case 'roadPrimary':
      body = line('#EBC98F', 3.4, { strokeLinecap: 'round' });
      break;
    case 'roadSecondary':
      body = line('#F2E1B6', 2.6, { strokeLinecap: 'round' });
      break;
    case 'roadMinor':
      body = (
        <>
          {line('#C9C2B0', 3, { strokeLinecap: 'round' })}
          {line('#FFFFFF', 1.8, { strokeLinecap: 'round' })}
        </>
      );
      break;
    case 'track':
      body = line('#9C8B6E', 1.4, { strokeDasharray: '3 2', opacity: 0.85 });
      break;
    case 'path':
      body = line('#7D7466', 1, { strokeDasharray: '2 2', opacity: 0.8 });
      break;
    case 'scree':
      body = box('#E2DFD8', { stroke: '#B9B4A8' });
      break;
    case 'scrub':
      body = box('#B5D39C');
      break;
    case 'wetland':
      body = (
        <>
          {box('#9CC3DB', { opacity: 0.5 })}
          {box('none', { stroke: '#4F8DB5', strokeDasharray: '1 2' })}
        </>
      );
      break;
    case 'cliff':
      body = (
        <>
          {line('#6E6A63', 1)}
          <Path
            d={`M2 ${MID + 2} H${W - 2}`}
            stroke="#6E6A63"
            strokeWidth={3}
            strokeDasharray="0.4 3"
          />
        </>
      );
      break;
    case 'ridge':
      body = line('#8A8478', 0.9);
      break;
    case 'water':
      body = box('#A9CCE3', { rx: 3 });
      break;
    case 'forest':
      body = box('#8FBF7A');
      break;
    case 'building':
      body = <Rect x={12} y={3} width={16} height={10} fill="#D8D2C4" stroke="#B9B2A2" />;
      break;
    case 'contour':
      body = line('#9A7448', 0.8, { opacity: 0.6 });
      break;
    case 'contourIndex':
      body = line('#9A7448', 1.6, { opacity: 0.8 });
      break;
    case 'protectedArea':
      body = line('#2E7D4F', 1.5, { strokeDasharray: '4 2' });
      break;
    case 'peak':
      body = (
        <Path d={`M${W / 2 - 6} ${H - 3} L${W / 2} 3 L${W / 2 + 6} ${H - 3} Z`} fill="#26332B" />
      );
      break;
    case 'saddle':
      return (
        <View style={styles.swatch}>
          <SvgXml xml={POI_ICON_SVG.saddle ?? ''} width={H} height={H} />
        </View>
      );
  }
  return (
    <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      {body}
    </Svg>
  );
}

/** The line layers as the map draws them (`mtb.ts`, `winter.ts`, `vertical.ts`), with their symbol. */
const LINE_SYMBOLS: Record<string, { lines: string; icon?: string }> = {
  'mtb-bicycle': {
    lines:
      '<path d="M2 12 H30" stroke="#5B2C83" stroke-width="5" stroke-dasharray="9 6"/>' +
      '<path d="M2 12 H30" stroke="#FFFFFF" stroke-width="1.8" stroke-dasharray="9 6"/>',
    icon: 'mtb-bicycle',
  },
  'winter-snowshoe': {
    lines:
      '<path d="M3 12 H30" stroke="#0B5C8C" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="0.1 6.5"/>',
    icon: 'winter-snowshoe',
  },
  'winter-ski': {
    lines: '<path d="M2 12 H30" stroke="#0B5C8C" stroke-width="3.5" stroke-dasharray="14 7"/>',
    icon: 'winter-ski',
  },
  'via-ferrata': {
    lines:
      '<path d="M2 12 H38" stroke="#9F1239" stroke-width="9" stroke-dasharray="2.5 5"/>' +
      '<path d="M2 12 H38" stroke="#9F1239" stroke-width="2"/>',
  },
};

function lineSymbolSvg(symbol: { lines: string; icon?: string }): string {
  const icon = symbol.icon ? LAYER_ICON_SVG[symbol.icon] : undefined;
  const inner = icon ? icon.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '') : '';
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="24" viewBox="0 0 56 24">' +
    `<g fill="none" stroke-linejoin="round">${symbol.lines}</g>` +
    (icon ? `<g transform="translate(32 0)">${inner}</g>` : '') +
    '</svg>'
  );
}

/** One entry of `getLegendEntries`; without symbol and colour it is a note under its layer. */
function EntryRow({ entry }: { entry: LegendEntry }): ReactNode {
  const { palette } = usePreferences();
  const dot = entry.labelKey.indexOf('.');
  const namespace = dot > 0 ? entry.labelKey.slice(0, dot) : 'map-layers';
  const key = dot > 0 ? entry.labelKey.slice(dot + 1) : entry.labelKey;
  const t = useTranslations(namespace);
  if (!entry.icon && !entry.color) {
    return <Text style={[styles.note, { color: palette['text-muted'] }]}>{t(key)}</Text>;
  }
  const iconName = entry.icon ?? '';
  const lineSymbol = LINE_SYMBOLS[iconName];
  const icon = lineSymbol
    ? lineSymbolSvg(lineSymbol)
    : (POI_ICON_SVG[iconName.replace(/^poi-/, '')] ?? LAYER_ICON_SVG[iconName]);
  return (
    <View style={styles.row}>
      {icon ? (
        <SvgXml xml={icon} width={lineSymbol ? (lineSymbol.icon ? 56 : 40) : 24} height={24} />
      ) : (
        <View style={[styles.colorSwatch, { backgroundColor: entry.color }]} />
      )}
      <Text style={[styles.rowText, { color: palette.text }]}>{t(key)}</Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: palette.text }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export function MapLegend({ activeGroups }: { activeGroups: readonly string[] }): ReactNode {
  const t = useTranslations('map-layers');
  const { palette, locale } = usePreferences();
  const muted = { color: palette['text-muted'] };
  const text = { color: palette.text };
  const entries = getLegendEntries(activeGroups);
  // Peak and saddle are under „Harta”; the categories of #1078 come with their own groups.
  const pois = activeGroups.includes('pois')
    ? Object.entries(POI_ICON_SVG).filter(([category]) => category !== 'peak' && category !== 'saddle')
    : [];

  return (
    <View style={styles.legend}>
      <Section title={t('legend.markings')}>
        <Text style={[styles.subtitle, muted]}>{t('legend.markingShapes')}</Text>
        <View style={styles.wrap}>
          {SHAPES.map((shape) => (
            <MarkingBadge
              key={shape}
              shape={shape}
              color={SHAPE_COLOR}
              label={t(`legend.shape.${shape}`)}
              textColor={palette.text}
            />
          ))}
        </View>
        <Text style={[styles.subtitle, muted]}>{t('legend.markingColors')}</Text>
        <View style={styles.wrap}>
          {COLORS.map((color) => (
            <MarkingBadge
              key={color}
              shape={COLOR_SHAPE}
              color={color}
              label={t(`legend.color.${color}`)}
              textColor={palette.text}
            />
          ))}
          <MarkingBadge
            shape="unknown"
            color="unknown"
            label={markingLabel({ shape: 'unknown', color: 'unknown' }, locale)}
            textColor={palette.text}
          />
        </View>
      </Section>

      <Section title={t('legend.trails')}>
        {LINES.map((line) => (
          <View key={line.key} style={styles.row}>
            <Svg width={40} height={12} viewBox="0 0 40 12">
              <Path d="M2 6 H38" stroke="#FFFFFF" strokeWidth={6} strokeLinecap="round" />
              <Path
                d="M2 6 H38"
                stroke={TRAIL_LINE}
                strokeWidth={3}
                strokeLinecap={line.dash ? 'butt' : 'round'}
                {...(line.dash ? { strokeDasharray: line.dash } : {})}
              />
            </Svg>
            <Text style={[styles.rowText, text]}>{t(`legend.${line.key}`)}</Text>
          </View>
        ))}
      </Section>

      <Section title={t('legend.map.title')}>
        {MAP_ROWS.map((row) => (
          <View key={row} style={styles.row}>
            <MapSwatch row={row} />
            <Text style={[styles.rowText, text]}>
              {row === 'contour' || row === 'contourIndex'
                ? t(`legend.map.${row}`, { interval: CONTOUR_INTERVAL_M, index: CONTOUR_INDEX_M })
                : t(`legend.map.${row}`)}
            </Text>
          </View>
        ))}
      </Section>

      {pois.length > 0 ? (
        <Section title={t('legend.poi')}>
          {pois.map(([category, svg]) => (
            <View key={category} style={styles.row}>
              <SvgXml xml={svg} width={24} height={24} />
              <Text style={[styles.rowText, text]}>{t(`poi.${category}`)}</Text>
            </View>
          ))}
        </Section>
      ) : null}

      <Section title={t('legend.parallel')}>
        <View style={styles.row}>
          <Svg width={40} height={24} viewBox="0 0 40 24">
            <Path d="M2 18 L38 6" stroke="#D7263D" strokeWidth={3} strokeLinecap="round" />
            <Path d="M2 23 L38 11" stroke="#1E5BB8" strokeWidth={3} strokeLinecap="round" />
          </Svg>
          <Text style={[styles.rowText, text]}>{t('legend.parallelText')}</Text>
        </View>
      </Section>

      {entries.length > 0 ? (
        <Section title={t('legend.layers')}>
          {entries.map((entry) => (
            <EntryRow key={entry.labelKey} entry={entry} />
          ))}
        </Section>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { gap: 20, paddingBottom: 8 },
  section: { gap: 4 },
  sectionTitle: { fontSize: 14, fontWeight: '600', marginBottom: 4 },
  subtitle: { fontSize: 12, marginTop: 2 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 32 },
  rowText: { flex: 1, fontSize: 14 },
  note: { fontSize: 12, paddingLeft: 4 },
  swatch: { width: W, height: H, alignItems: 'center' },
  colorSwatch: { width: 24, height: 12, borderRadius: 2 },
});
