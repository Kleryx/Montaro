import type { ReactNode } from 'react';
import { Switch as NativeSwitch, type SwitchProps } from 'react-native';

import { usePreferences } from '@/providers/preferences';

/** The web's switch (packages/ui Switch): dark track when on, grey when off, white thumb. */
export function Switch(props: SwitchProps): ReactNode {
  const { palette } = usePreferences();
  return (
    <NativeSwitch
      trackColor={{ false: palette['border-strong'], true: palette.chrome }}
      thumbColor={palette['on-chrome']}
      ios_backgroundColor={palette['border-strong']}
      {...props}
    />
  );
}
