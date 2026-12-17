import { Tabs } from 'expo-router';
import { type ComponentProps, type ReactNode, useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { TAB_BAR_HEIGHT } from '@/components/SosButton';
import { TabIcon, type TabIconName } from '@/components/TabIcon';
import { type MenuTab, TabMenu } from '@/features/hub/TabMenu';
import { LiveShareDot, useLiveShareOn } from '@/features/live-share';
import { usePreferences } from '@/providers/preferences';

type TabName = 'index' | 'explore' | 'activity' | 'safety' | 'profile';
// The web's sections (nav-items.tsx), plus Profile, which the web keeps in the header menu.
const TABS: readonly { name: TabName; key: string; icon: TabIconName; menu?: MenuTab }[] = [
  { name: 'index', key: 'map', icon: 'map' },
  { name: 'explore', key: 'explore', icon: 'explore' },
  { name: 'activity', key: 'activity', icon: 'activity', menu: 'activity' },
  { name: 'safety', key: 'safety', icon: 'safety', menu: 'safety' },
  { name: 'profile', key: 'profile', icon: 'profile' },
];

export default function TabsLayout(): ReactNode {
  const t = useTranslations('mobile-common');
  const more = useTranslations('mobile-more');
  const { palette } = usePreferences();
  const sharing = useLiveShareOn();
  const insets = useSafeAreaInsets();
  const [menu, setMenu] = useState<MenuTab | null>(null);
  const close = useCallback(() => setMenu(null), []);
  const barHeight = TAB_BAR_HEIGHT + insets.bottom;

  const options: ComponentProps<typeof Tabs>['screenOptions'] = {
    headerShown: false,
    tabBarActiveTintColor: palette.text,
    tabBarInactiveTintColor: palette['text-muted'],
    tabBarStyle: {
      height: barHeight,
      paddingBottom: insets.bottom,
      paddingTop: 6,
      backgroundColor: palette.surface,
      borderTopColor: palette.border,
    },
    tabBarLabelStyle: { fontSize: 12, fontFamily: 'Quicksand_600SemiBold' },
    // Room for the whole lime pill: the default icon box is narrower and cut its round ends.
    tabBarIconStyle: { width: 56, height: 30 },
  };
  return (
    <View style={{ flex: 1 }}>
      <Tabs screenOptions={options}>
        {TABS.map((tab) => (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            listeners={{
              tabPress: (event) => {
                if (tab.menu) {
                  // Activity and Safety open their menu above the bar, not a page (#1354).
                  event.preventDefault();
                  setMenu((open) => (open === tab.menu ? null : (tab.menu ?? null)));
                } else {
                  setMenu(null);
                }
              },
            }}
            options={{
              title: t(`tabs.${tab.key}`),
              // While the location is shared the Safety tab says so (the dot is only seen).
              tabBarAccessibilityLabel:
                tab.name === 'safety' && sharing
                  ? `${t(`tabs.${tab.key}`)}. ${more(`liveShare.${sharing}`)}`
                  : t(`tabs.${tab.key}`),
              tabBarLabelStyle: {
                fontSize: 12,
                fontFamily:
                  menu === tab.menu && tab.menu ? 'Quicksand_700Bold' : 'Quicksand_600SemiBold',
              },
              tabBarIcon: ({ focused }) => {
                const active = menu ? menu === tab.menu : focused;
                // The active tab: the icon on a lime pill, as clear in light as in dark (#1354).
                // Safety carries a pulsing dot while the live location is shared (#1483).
                return (
                  <View>
                    <View
                      style={[styles.pill, active && { backgroundColor: palette.accent }]}
                    >
                      <TabIcon
                        name={tab.icon}
                        color={active ? palette['on-accent'] : palette['text-muted']}
                      />
                    </View>
                    {tab.name === 'safety' ? <LiveShareDot /> : null}
                  </View>
                );
              },
            }}
          />
        ))}
      </Tabs>
      {menu ? <TabMenu tab={menu} bottom={barHeight} onClose={close} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    width: 56,
    height: 30,
    borderRadius: 15,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
