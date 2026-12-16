import { Tabs } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';

import { TAB_BAR_HEIGHT } from '@/components/SosButton';
import { TabIcon, type TabIconName } from '@/components/TabIcon';
import { usePreferences } from '@/providers/preferences';

type TabName = 'index' | 'explore' | 'activity' | 'safety' | 'profile';
// The web's sections (nav-items.tsx), plus Profile, which the web keeps in the header menu.
const TABS: readonly { name: TabName; key: string; icon: TabIconName }[] = [
  { name: 'index', key: 'map', icon: 'map' },
  { name: 'explore', key: 'explore', icon: 'explore' },
  { name: 'activity', key: 'activity', icon: 'activity' },
  { name: 'safety', key: 'safety', icon: 'safety' },
  { name: 'profile', key: 'profile', icon: 'profile' },
];

export default function TabsLayout(): ReactNode {
  const t = useTranslations('mobile-common');
  const { palette } = usePreferences();
  const options: ComponentProps<typeof Tabs>['screenOptions'] = {
    headerShown: false,
    tabBarActiveTintColor: palette.brand,
    tabBarInactiveTintColor: palette['text-muted'],
    tabBarStyle: {
      height: TAB_BAR_HEIGHT,
      backgroundColor: palette.surface,
      borderTopColor: palette.border,
    },
    tabBarLabelStyle: { fontSize: 12, fontFamily: 'Quicksand_600SemiBold' },
  };
  return (
    <View style={{ flex: 1 }}>
      <Tabs screenOptions={options}>
        {TABS.map((tab) => (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            options={{
              title: t(`tabs.${tab.key}`),
              tabBarAccessibilityLabel: t(`tabs.${tab.key}`),
              tabBarIcon: ({ color }) => <TabIcon name={tab.icon} color={color} />,
            }}
          />
        ))}
      </Tabs>
      {/* No floating SOS over the screens any more (#1315): it is in Profile → Safety. */}
    </View>
  );
}
