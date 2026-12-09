import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { NavigationScreen } from '@/features/navigation';

function first(value: string | string[] | undefined): string | null {
  const item = Array.isArray(value) ? value[0] : value;
  return item && item.length > 0 ? item : null;
}

export default function NavigateRoute(): ReactNode {
  const params = useLocalSearchParams<{ trail?: string; plan?: string }>();
  return <NavigationScreen trail={first(params.trail)} plan={first(params.plan)} />;
}
