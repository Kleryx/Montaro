import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { TrailScreen } from '@/features/trail';

export default function TrailRoute(): ReactNode {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <TrailScreen slug={Array.isArray(slug) ? (slug[0] ?? '') : (slug ?? '')} />;
}
