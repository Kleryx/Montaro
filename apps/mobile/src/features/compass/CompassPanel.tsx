import { TOUCH_TARGET } from '@montaro/tokens';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useFormatter, useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { loadCachedLandmarks } from '../emergency/landmarks';
import { projectOnRoute } from '../navigation/geometry';
import { usePlanSource, useTrailSource, type NavigationSource, type NavigationTarget } from '../navigation/source';
import {
  MAX_OFFSET_FOR_PROFILE_M,
  cardinalOf,
  legTo,
  nextDecisionPoint,
  profileElevationAt,
  relativeDeg,
  routeEnd,
  type Leg,
} from './bearing';
import { useHeading, usePosition } from './useSensors';

type TargetKind = 'turn' | 'end' | 'poi';
const KINDS: readonly TargetKind[] = ['turn', 'end', 'poi'];
const POI_CHOICES = 5;

function first(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v !== undefined && v !== '' ? v : null;
}

/**
 * Compass and altitude while navigating, in the slot of the navigation screen. The screen passes
 * nothing, so the route comes from the same trail or plan as the screen (`?trail=` or `?plan=`),
 * from the data saved on the phone when there is no connection.
 */
export function CompassPanel(): ReactNode {
  const params = useLocalSearchParams<{ trail?: string | string[]; plan?: string | string[] }>();
  const trail = first(params.trail);
  const plan = first(params.plan);
  if (trail !== null) return <TrailCompass slug={trail} />;
  if (plan !== null) return <PlanCompass id={plan} />;
  return <CompassView target={null} />;
}

function TrailCompass({ slug }: { slug: string }): ReactNode {
  return <FromSource source={useTrailSource(slug)} />;
}

function PlanCompass({ id }: { id: string }): ReactNode {
  return <FromSource source={usePlanSource(id)} />;
}

function FromSource({ source }: { source: NavigationSource }): ReactNode {
  return <CompassView target={source.status === 'ready' ? source.target : null} />;
}

function CompassView({ target }: { target: NavigationTarget | null }): ReactNode {
  const t = useTranslations('mobile-compass');
  const format = useFormatter();
  const { palette } = usePreferences();
  const heading = useHeading();
  const position = usePosition();
  const [kind, setKind] = useState<TargetKind>('turn');
  const [poiKey, setPoiKey] = useState<string | null>(null);

  const textColor = { color: palette.text };
  const mutedColor = { color: palette['text-muted'] };
  const unknown = t('unknown');

  const here = position.lon !== null && position.lat !== null ? { lon: position.lon, lat: position.lat } : null;

  const previousAlong = useRef<number | null>(null);
  const projection = useMemo(() => {
    if (target === null || here === null) return null;
    return projectOnRoute(target.route, here.lon, here.lat, previousAlong.current);
  }, [target, here?.lon, here?.lat]); // eslint-disable-line react-hooks/exhaustive-deps
  previousAlong.current = projection?.alongM ?? null;

  const landmarks = useMemo(() => loadCachedLandmarks(), []);
  const poiChoices = useMemo(() => {
    if (here === null) return [];
    return landmarks
      .map((poi) => ({ poi, key: `${poi.lon},${poi.lat}`, leg: legTo(here, poi) }))
      .sort((a, b) => a.leg.distanceM - b.leg.distanceM)
      .slice(0, POI_CHOICES);
  }, [landmarks, here?.lon, here?.lat]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosenPoi = poiChoices.find((c) => c.key === poiKey) ?? poiChoices[0] ?? null;

  const distance = (m: number): string =>
    m < 1000
      ? t('units.m', { value: format.number(Math.round(m)) })
      : t('units.km', { value: format.number(m / 1000, { maximumFractionDigits: 1 }) });

  // The chosen target: a leg (straight line from the phone) or the reason it is unknown.
  let leg: Leg | null = null;
  let alongM: number | null = null;
  let targetName = '';
  let missing: string | null = null;
  if (here === null) {
    missing = t('target.noPosition');
  } else if (kind === 'poi') {
    if (chosenPoi === null) missing = t('target.noPois');
    else {
      leg = chosenPoi.leg;
      targetName = chosenPoi.poi.name ?? t('target.poiUnnamed');
    }
  } else if (target === null) {
    missing = t('target.noRoute');
  } else if (kind === 'end') {
    const end = routeEnd(target.route);
    if (end === null) missing = t('target.noRoute');
    else {
      leg = legTo(here, end);
      alongM = projection === null ? null : Math.max(0, end.alongM - projection.alongM);
      targetName = t('target.end');
    }
  } else {
    const turn = projection === null ? null : nextDecisionPoint(target.route, projection.alongM);
    if (turn === null) missing = projection === null ? t('target.noRoute') : t('target.noTurn');
    else {
      leg = legTo(here, turn);
      alongM = Math.max(0, turn.alongM - (projection?.alongM ?? 0));
      targetName = t('target.turn');
    }
  }

  const relative = leg !== null && heading.deg !== null ? relativeDeg(leg.bearingDeg, heading.deg) : null;
  let relativeText = t('target.relativeUnknown');
  if (relative !== null) {
    const abs = Math.round(Math.abs(relative));
    relativeText =
      abs <= 10
        ? t('target.relativeAhead')
        : abs >= 170
          ? t('target.relativeBehind')
          : t(relative > 0 ? 'target.relativeRight' : 'target.relativeLeft', { deg: abs });
  }

  const headingDeg = heading.deg === null ? null : Math.round(heading.deg);
  const headingText =
    headingDeg === null
      ? heading.status === 'unavailable'
        ? t('heading.unavailable')
        : heading.status === 'waiting'
          ? t('heading.waiting')
          : unknown
      : t('heading.value', { deg: headingDeg, direction: t(`direction.${cardinalOf(headingDeg)}`) });

  const gpsText =
    position.altitudeM === null
      ? t('altitude.gpsUnknown')
      : position.altitudePrecisionM === null
        ? t('altitude.gpsNoPrecision', { altitude: Math.round(position.altitudeM) })
        : t('altitude.gps', {
            altitude: Math.round(position.altitudeM),
            precision: Math.round(position.altitudePrecisionM),
          });
  const farFromRoute = projection !== null && projection.offsetM > MAX_OFFSET_FOR_PROFILE_M;
  const routeAltitude =
    target === null || target.profile === null || projection === null || farFromRoute
      ? null
      : profileElevationAt(
          target.profile.distancesM,
          target.profile.elevationsM,
          target.route.totalM,
          projection.alongM,
        );
  const routeText =
    routeAltitude === null
      ? t('altitude.routeUnknown')
      : t('altitude.route', { altitude: Math.round(routeAltitude) });

  const card = { borderColor: palette['border-strong'], backgroundColor: palette.surface };

  return (
    <View style={styles.wrap}>
      <Text accessibilityRole="header" style={[styles.title, textColor]}>
        {t('title')}
      </Text>

      <View
        accessible
        accessibilityLabel={
          headingDeg === null
            ? `${t('heading.label')}: ${headingText}`
            : t('heading.a11y', { deg: headingDeg, direction: t(`direction.${cardinalOf(headingDeg)}`) })
        }
        style={[styles.card, card]}
      >
        <Text style={[styles.label, mutedColor]}>{t('heading.label')}</Text>
        <Text style={[styles.value, textColor]}>{headingText}</Text>
        {heading.reference !== null ? (
          <Text style={[styles.hint, mutedColor]}>
            {t('heading.reference', { reference: t(heading.reference === 'true' ? 'heading.true' : 'heading.magnetic') })}
          </Text>
        ) : null}
      </View>
      {heading.status === 'ready' && heading.weak ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.hint, { color: palette['critical-text'] }]}>
          {'! '}
          {t('heading.calibrate')}
        </Text>
      ) : null}

      <View accessibilityRole="radiogroup" accessibilityLabel={t('target.label')} style={styles.chips}>
        {KINDS.map((k) => {
          const selected = kind === k;
          return (
            <Pressable
              key={k}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={t(`target.${k}`)}
              onPress={() => setKind(k)}
              style={[
                styles.chip,
                {
                  borderColor: palette['border-strong'],
                  backgroundColor: selected ? palette['surface-muted'] : palette.bg,
                  borderWidth: selected ? 3 : 1,
                },
              ]}
            >
              <Text style={[styles.chipText, textColor]}>
                {selected ? '✓ ' : ''}
                {t(`target.${k}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {kind === 'poi' && poiChoices.length > 1 ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={t('target.poiChoose')} style={styles.chips}>
          {poiChoices.map((choice) => {
            const selected = chosenPoi?.key === choice.key;
            const name = choice.poi.name ?? t('target.poiUnnamed');
            return (
              <Pressable
                key={choice.key}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${name}, ${distance(choice.leg.distanceM)}`}
                onPress={() => setPoiKey(choice.key)}
                style={[
                  styles.chip,
                  {
                    borderColor: palette['border-strong'],
                    backgroundColor: selected ? palette['surface-muted'] : palette.bg,
                    borderWidth: selected ? 3 : 1,
                  },
                ]}
              >
                <Text style={[styles.chipText, textColor]}>
                  {selected ? '✓ ' : ''}
                  {name} · {distance(choice.leg.distanceM)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={
          leg === null
            ? (missing ?? unknown)
            : `${t('target.a11y', {
                target: targetName,
                distance: distance(leg.distanceM),
                deg: Math.round(leg.bearingDeg),
              })}. ${relativeText}`
        }
        style={[styles.card, styles.targetCard, card]}
      >
        {leg === null ? (
          <Text style={[styles.body, mutedColor]}>{missing ?? unknown}</Text>
        ) : (
          <>
            <Text
              accessibilityElementsHidden
              importantForAccessibility="no"
              style={[
                styles.arrow,
                textColor,
                relative !== null ? { transform: [{ rotate: `${relative}deg` }] } : null,
              ]}
            >
              {relative !== null ? '↑' : '?'}
            </Text>
            <View style={styles.targetText}>
              <Text style={[styles.value, textColor]}>{targetName}</Text>
              <Text style={[styles.body, textColor]}>
                {t('target.straight', {
                  distance: distance(leg.distanceM),
                  deg: Math.round(leg.bearingDeg),
                  direction: t(`direction.${cardinalOf(leg.bearingDeg)}`),
                })}
              </Text>
              {alongM !== null ? (
                <Text style={[styles.body, textColor]}>{t('target.alongRoute', { distance: distance(alongM) })}</Text>
              ) : null}
              <Text style={[styles.hint, mutedColor]}>{relativeText}</Text>
              {kind === 'turn' ? <Text style={[styles.hint, mutedColor]}>{t('target.turnHint')}</Text> : null}
            </View>
          </>
        )}
      </View>

      <View accessible style={[styles.card, card]}>
        <Text style={[styles.label, mutedColor]}>{t('altitude.label')}</Text>
        <Text style={[styles.value, textColor]}>{gpsText}</Text>
        <Text style={[styles.value, textColor]}>{routeText}</Text>
        {farFromRoute ? <Text style={[styles.hint, mutedColor]}>{t('altitude.offRoute')}</Text> : null}
        <Text style={[styles.hint, mutedColor]}>{t('altitude.hint')}</Text>
      </View>

      {position.status === 'denied' ? (
        <Text accessibilityRole="alert" style={[styles.hint, { color: palette['critical-text'] }]}>
          {t('errors.permission')}
        </Text>
      ) : null}
      {position.status === 'error' ? (
        <Text accessibilityRole="alert" style={[styles.hint, { color: palette['critical-text'] }]}>
          {t('errors.position')}
        </Text>
      ) : null}
      <Text style={[styles.hint, mutedColor]}>{t('disclaimer')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  title: { fontSize: 18, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 2 },
  targetCard: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH_TARGET },
  targetText: { flex: 1, gap: 2 },
  label: { fontSize: 14 },
  value: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 16 },
  hint: { fontSize: 14 },
  arrow: { fontSize: 40, fontWeight: '700', width: 48, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontSize: 16, fontWeight: '600' },
});
