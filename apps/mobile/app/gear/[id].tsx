import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { GearListScreen } from '@/features/more/account-screens';

export default function Screen(): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <GearListScreen id={id ?? ''} />;
}
