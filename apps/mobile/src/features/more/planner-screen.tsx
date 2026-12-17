import { GeoJSONSource, Layer, type PressEvent } from '@maplibre/maplibre-react-native';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { type NativeSyntheticEvent, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import {
  Card,
  Chip,
  ChipRow,
  ErrorView,
  Heading,
  kitStyles,
  Loading,
  Muted,
  PrimaryButton,
  SecondaryButton,
  Stat,
} from '@/components/kit';
import { Text, TextInput } from '@/components/ui/Text';
import { useMe } from '@/features/auth';
import { MontaroMapView } from '@/features/map';
import { usePreferences } from '@/providers/preferences';

import { fetchPlans, fetchRoute, PLANNER_PROFILES, type PlannerProfile, savePlan } from './api';
import { formatAgo, formatDuration, formatKm, formatMeters } from './format';

type Point = { lon: number; lat: number };

/**
 * The route planner (#1483): tap the map to add points; the server routes them along OSM paths,
 * as on the web. A route that can't be found is said plainly, never drawn as a straight line.
 */
export function PlannerScreen(): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const me = useMe();
  const client = useQueryClient();
  const [points, setPoints] = useState<Point[]>([]);
  const [profile, setProfile] = useState<PlannerProfile>('hiking');
  const [name, setName] = useState('');
  const [savedId, setSavedId] = useState<string | null>(null);

  const route = useQuery({
    queryKey: ['planner-route', profile, points],
    queryFn: ({ signal }) => fetchRoute(points, profile, signal),
    enabled: points.length >= 2,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const plans = useQuery({
    queryKey: ['plans'],
    queryFn: ({ signal }) => fetchPlans(signal),
    enabled: Boolean(me.data),
  });
  const save = useMutation({
    mutationFn: () => savePlan(name.trim() || t('planner.defaultName'), profile, points),
    onSuccess: (plan) => {
      setSavedId(plan.id);
      void client.invalidateQueries({ queryKey: ['plans'] });
    },
  });

  const change = (next: Point[]) => {
    setPoints(next);
    setSavedId(null);
    save.reset();
  };
  const onPress = (event: NativeSyntheticEvent<PressEvent>) => {
    const [lon, lat] = event.nativeEvent.lngLat;
    change([...points, { lon, lat }]);
  };

  const current = points.length >= 2 ? route.data : undefined;
  const stats = current?.stats;
  const unknown = t('state.unknown');
  const markers = {
    type: 'FeatureCollection' as const,
    features: points.map((point, index) => ({
      type: 'Feature' as const,
      properties: { label: String(index + 1), end: index === 0 || index === points.length - 1 ? 1 : 0 },
      geometry: { type: 'Point' as const, coordinates: [point.lon, point.lat] },
    })),
  };

  return (
    <View style={[styles.fill, { backgroundColor: palette.bg }]}>
      <View style={styles.map}>
        <MontaroMapView onPress={onPress} attributionInset={12}>
          {current ? (
            <GeoJSONSource id="planner-route" data={{ type: 'Feature', properties: {}, geometry: current.geometry }}>
              <Layer
                id="planner-route-casing"
                type="line"
                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                paint={{ 'line-color': '#FFFFFF', 'line-width': 8 }}
              />
              <Layer
                id="planner-route-line"
                type="line"
                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                paint={{ 'line-color': palette.brand, 'line-width': 4 }}
              />
            </GeoJSONSource>
          ) : null}
          <GeoJSONSource id="planner-points" data={markers}>
            <Layer
              id="planner-points-circle"
              type="circle"
              paint={{
                'circle-radius': ['case', ['==', ['get', 'end'], 1], 10, 7],
                'circle-color': palette.accent,
                'circle-stroke-color': '#101915',
                'circle-stroke-width': 2,
              }}
            />
            <Layer
              id="planner-points-label"
              type="symbol"
              layout={{ 'text-field': ['get', 'label'], 'text-size': 11, 'text-allow-overlap': true }}
              paint={{ 'text-color': '#101915' }}
            />
          </GeoJSONSource>
        </MontaroMapView>
        {route.isFetching ? (
          <View style={[styles.badge, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={{ color: palette.text, fontWeight: '600' }}>{t('planner.routing')}</Text>
          </View>
        ) : null}
      </View>

      <ScrollView style={styles.panel} contentContainerStyle={styles.panelContent} keyboardShouldPersistTaps="handled">
        {points.length === 0 ? <Muted>{t('planner.intro')}</Muted> : null}
        <ChipRow>
          {PLANNER_PROFILES.map((key) => (
            <Chip key={key} label={t(`planner.profile.${key}`)} selected={profile === key} onPress={() => setProfile(key)} />
          ))}
        </ChipRow>
        <View style={[kitStyles.row, styles.between]}>
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 16 }}>{t('planner.points', { count: points.length })}</Text>
          <View style={kitStyles.row}>
            <SecondaryButton label={t('planner.undo')} disabled={points.length === 0} onPress={() => change(points.slice(0, -1))} />
            <SecondaryButton label={t('planner.clear')} tone="danger" disabled={points.length === 0} onPress={() => change([])} />
          </View>
        </View>
        {points.length === 1 ? <Muted>{t('planner.needTwo')}</Muted> : null}
        {points.length >= 2 && route.isError ? (
          <Text accessibilityRole="alert" style={{ color: palette['critical-text'], fontWeight: '600' }}>
            ⚠ {t('planner.routeFailed')}
          </Text>
        ) : null}

        {stats ? (
          <Card>
            <View style={kitStyles.stats}>
              <Stat label={t('planner.length')} value={formatKm(stats.length_m, locale, unknown)} />
              <Stat label={t('planner.ascent')} value={formatMeters(stats.ascent_m, locale, unknown)} />
              <Stat label={t('planner.duration')} value={formatDuration(stats.duration_s, unknown)} />
            </View>
            <Muted>{t('planner.estimate')}</Muted>
            {current && current.trails_used.length > 0 ? (
              <>
                <Muted>{t('planner.trails')}</Muted>
                {current.trails_used.map((trail) => (
                  <Text
                    key={trail.slug}
                    accessibilityRole="link"
                    onPress={() => router.push(`/trail/${trail.slug}` as never)}
                    style={{ color: palette.brand, fontWeight: '600', textDecorationLine: 'underline', paddingVertical: 4 }}
                  >
                    {trail.name ?? unknown} · {formatKm(trail.length_m, locale, unknown)}
                  </Text>
                ))}
              </>
            ) : null}
            {current && current.attribution.length > 0 ? <Muted>{current.attribution.join(' · ')}</Muted> : null}
          </Card>
        ) : null}

        {stats ? (
          me.data ? (
            <Card>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder={t('planner.defaultName')}
                placeholderTextColor={palette['text-muted']}
                accessibilityLabel={t('planner.name')}
                style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.bg }]}
              />
              <PrimaryButton
                label={t('planner.save')}
                disabled={save.isPending || savedId !== null}
                busy={save.isPending}
                onPress={() => save.mutate()}
              />
              {savedId ? <Text style={{ color: palette.text, fontWeight: '600' }}>✓ {t('planner.saved')}</Text> : null}
              {save.isError ? (
                <Text accessibilityRole="alert" style={{ color: palette['critical-text'], fontWeight: '600' }}>
                  ⚠ {t('planner.saveFailed')}
                </Text>
              ) : null}
            </Card>
          ) : (
            <SecondaryButton label={t('planner.loginToSave')} onPress={() => router.push('/login')} />
          )
        ) : null}

        {me.data ? (
          <>
            <Heading>{t('planner.myPlans')}</Heading>
            {plans.isPending ? (
              <Loading />
            ) : plans.isError ? (
              <ErrorView error={plans.error} onRetry={() => void plans.refetch()} />
            ) : plans.data.items.length === 0 ? (
              <Muted>{t('planner.noPlans')}</Muted>
            ) : (
              plans.data.items.map((plan) => (
                <Card key={plan.id}>
                  <Text style={{ color: palette.text, fontWeight: '700', fontSize: 16 }}>{plan.name}</Text>
                  <Muted>
                    {t.has(`planner.profile.${plan.profile}`) ? t(`planner.profile.${plan.profile}`) : plan.profile} ·{' '}
                    {formatKm(plan.stats.length_m, locale, unknown)} · {formatAgo(plan.updated_at, locale, unknown)}
                  </Muted>
                </Card>
              ))
            )}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  map: { height: '50%' },
  badge: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  panel: { flex: 1 },
  panelContent: { padding: 16, paddingBottom: 40, gap: 12 },
  between: { justifyContent: 'space-between', flexWrap: 'wrap' },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
});
