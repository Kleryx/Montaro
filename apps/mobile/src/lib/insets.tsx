import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { type EdgeInsets, SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * The shell pads the app below the status bar once (#1483). Under it the top inset is 0, so the
 * stack headers and the screens don't add the status bar again: that was the empty band above
 * the titles. Full-screen modals draw over the whole screen and read the real insets here.
 */
const DeviceInsetsContext = createContext<EdgeInsets | null>(null);

export function BelowStatusBar({ children }: { children: ReactNode }): ReactNode {
  const insets = useSafeAreaInsets();
  const inner = useMemo(() => ({ ...insets, top: 0 }), [insets]);
  return (
    <DeviceInsetsContext.Provider value={insets}>
      <SafeAreaInsetsContext.Provider value={inner}>{children}</SafeAreaInsetsContext.Provider>
    </DeviceInsetsContext.Provider>
  );
}

/** The insets of the whole screen, status bar included (for modals). */
export function useDeviceInsets(): EdgeInsets {
  const inner = useSafeAreaInsets();
  return useContext(DeviceInsetsContext) ?? inner;
}
