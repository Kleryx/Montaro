import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { TourScreen } from '@/features/more/tours-screens';

export default function Screen(): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TourScreen id={id ?? ''} />;
}
