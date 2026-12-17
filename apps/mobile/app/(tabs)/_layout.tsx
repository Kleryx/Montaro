import { Tabs } from 'expo-router';
import { type ComponentProps, type ReactNode, useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { TabIcon, type TabIconName } from '@/components/TabIcon';
import { type MenuTab, TabMenu } from '@/features/hub/TabMenu';
import { LiveShareDot, useLiveShareOn } from '@/features/live-share';
import {
  FLOATING_BAR_GAP,
  FLOATING_BAR_HEIGHT,
  TabBarSpaceContext,
  withAlpha,
} from '@/lib/tab-bar-space';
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
  // The menu floats above the screen's bottom edge, so the screens run under it (#1483).
  const barBottom = insets.bottom + FLOATING_BAR_GAP;
  const space = barBottom + FLOATING_BAR_HEIGHT;

  const options: ComponentProps<typeof Tabs>['screenOptions'] = {
    headerShown: false,
    tabBarActiveTintColor: palette.text,
    tabBarInactiveTintColor: palette['text-muted'],
    // A rounded capsule with margins all round, slightly see-through, over the screen's content.
    tabBarStyle: {
      position: 'absolute',
      // start/end, not left/right: the tab bar's own style sets start/end 0, and those win.
      start: 28,
      end: 28,
      bottom: barBottom,
      height: FLOATING_BAR_HEIGHT,
      paddingTop: 8,
      paddingBottom: 8,
      paddingHorizontal: 10,
      borderRadius: FLOATING_BAR_HEIGHT / 2,
      borderWidth: 1,
      borderTopWidth: 1,
      borderColor: palette.border,
      borderTopColor: palette.border,
      backgroundColor: withAlpha(palette.surface, 0.9),
      elevation: 10,
      shadowColor: '#000',
      shadowOpacity: 0.18,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 6 },
    },
    tabBarLabelStyle: { fontSize: 12, fontFamily: 'Quicksand_600SemiBold' },
    // Room for the whole lime pill: the default icon box is narrower and cut its round ends.
    tabBarIconStyle: { width: 56, height: 30 },
  };
  return (
    <TabBarSpaceContext.Provider value={space}>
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
                      <View style={[styles.pill, active && { backgroundColor: palette.accent }]}>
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
        {menu ? <TabMenu tab={menu} bottom={space} onClose={close} /> : null}
      </View>
    </TabBarSpaceContext.Provider>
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
