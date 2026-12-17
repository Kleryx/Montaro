import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { type EdgeInsets, SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
// Nu e exportat din pachet; Metro încarcă react-native-screens din `src`, deci e același context
// pe care îl citesc header-ele native.
import { EdgeInsetApplicationContext } from 'react-native-screens/src/components/contexts/EdgeInsetApplicationContext';

/**
 * The shell pads the app below the status bar once (#1483). Under it the top inset is 0, so the
 * stack headers and the screens don't add the status bar again: that was the empty band above
 * the titles. Full-screen modals draw over the whole screen and read the real insets here.
 */
const DeviceInsetsContext = createContext<EdgeInsets | null>(null);

// Pe Android, header-ul nativ (react-native-screens 4.x) adaugă singur bara de stare deasupra
// titlului, din WindowInsets, oricât ar fi `insets.top` în JS: asta era banda goală de deasupra
// titlurilor. Îi spunem că sus s-a aplicat deja (de shell).
const TOP_ALREADY_APPLIED = {
  topAlreadyApplied: true,
  leftDisabled: false,
  rightDisabled: false,
  bottomDisabled: false,
};

export function BelowStatusBar({ children }: { children: ReactNode }): ReactNode {
  const insets = useSafeAreaInsets();
  const inner = useMemo(() => ({ ...insets, top: 0 }), [insets]);
  return (
    <DeviceInsetsContext.Provider value={insets}>
      <SafeAreaInsetsContext.Provider value={inner}>
        <EdgeInsetApplicationContext.Provider value={TOP_ALREADY_APPLIED}>{children}</EdgeInsetApplicationContext.Provider>
      </SafeAreaInsetsContext.Provider>
    </DeviceInsetsContext.Provider>
  );
}

/** The insets of the whole screen, status bar included (for modals). */
export function useDeviceInsets(): EdgeInsets {
  const inner = useSafeAreaInsets();
  return useContext(DeviceInsetsContext) ?? inner;
}
