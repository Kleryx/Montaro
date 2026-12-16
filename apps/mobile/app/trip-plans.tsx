import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';

import { TripPlansSection } from '@/features/trip-plan';

export default function Screen(): ReactNode {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
      <TripPlansSection />
    </ScrollView>
  );
}
