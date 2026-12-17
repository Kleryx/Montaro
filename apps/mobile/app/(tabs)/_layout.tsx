import { Tabs } from 'expo-router';
import { type ComponentProps, type ReactNode, useCallback, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import type { TabIconName } from '@/components/TabIcon';
import { FloatingTabBar } from '@/features/hub/FloatingTabBar';
import { type MenuTab, TabMenu } from '@/features/hub/TabMenu';
import { useLiveShareOn } from '@/features/live-share';
import { FLOATING_BAR_GAP, FLOATING_BAR_HEIGHT, TabBarSpaceContext } from '@/lib/tab-bar-space';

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
  const sharing = useLiveShareOn();
  const insets = useSafeAreaInsets();
  const [menu, setMenu] = useState<MenuTab | null>(null);
  const close = useCallback(() => setMenu(null), []);
  // The menu floats above the screen's bottom edge, so the screens run under it (#1483).
  const barBottom = insets.bottom + FLOATING_BAR_GAP;
  const space = barBottom + FLOATING_BAR_HEIGHT;

  return (
    <TabBarSpaceContext.Provider value={space}>
      <View style={{ flex: 1 }}>
        <Tabs
          screenOptions={{ headerShown: false }}
          tabBar={(props) => (
            <FloatingTabBar
              {...(props as unknown as ComponentProps<typeof FloatingTabBar>)}
              tabs={TABS}
              menu={menu}
              bottom={barBottom}
            />
          )}
        >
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
              }}
            />
          ))}
        </Tabs>
        {menu ? <TabMenu tab={menu} bottom={space} onClose={close} /> : null}
      </View>
    </TabBarSpaceContext.Provider>
  );
}
