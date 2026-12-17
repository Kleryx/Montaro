import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { GuideScreen } from '@/features/learn/LearnScreens';

export default function Screen(): ReactNode {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <GuideScreen slug={slug ?? ''} />;
}
