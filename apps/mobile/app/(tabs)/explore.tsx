import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { Segmented } from '@/components/kit';
import { ExploreScreen } from '@/features/explore';
import { PeaksList, ToursList } from '@/features/more/tours-screens';
import { usePreferences } from '@/providers/preferences';

type Section = 'trails' | 'peaks' | 'tours';

/** Explore, as on the web: trails, peaks and group tours, one tap apart (#1483). */
export default function Screen(): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette } = usePreferences();
  const [section, setSection] = useState<Section>('trails');
  const options = (['trails', 'peaks', 'tours'] as const).map((value) => ({ value, label: t(`explore.${value}`) }));
  return (
    <View style={[styles.fill, { backgroundColor: palette.bg }]}>
      <View style={styles.bar}>
        <Segmented options={options} value={section} onChange={setSection} />
      </View>
      <View style={styles.fill}>
        {section === 'trails' ? <ExploreScreen /> : section === 'peaks' ? <PeaksList /> : <ToursList />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: { paddingHorizontal: 12, paddingTop: 8 },
});
