import { Tabs } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { Text, View, type ColorValue } from 'react-native';
import { useTranslations } from 'use-intl';

import { SosButton, TAB_BAR_HEIGHT } from '@/components/SosButton';
import { usePreferences } from '@/providers/preferences';

type TabName = 'index' | 'explore' | 'record' | 'saved' | 'profile';
const TABS: readonly { name: TabName; key: string; glyph: string }[] = [
  { name: 'index', key: 'map', glyph: '◉' },
  { name: 'explore', key: 'explore', glyph: '⌕' },
  { name: 'record', key: 'record', glyph: '●' },
  { name: 'saved', key: 'saved', glyph: '★' },
  { name: 'profile', key: 'profile', glyph: '☺' },
];

function Glyph({ children, color }: { children: string; color: ColorValue }): ReactNode {
  return (
    <Text accessible={false} style={{ color, fontSize: 20 }}>
      {children}
    </Text>
  );
}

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
    tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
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
              tabBarIcon: ({ color }) => <Glyph color={color}>{tab.glyph}</Glyph>,
            }}
          />
        ))}
      </Tabs>
      <SosButton />
    </View>
  );
}
