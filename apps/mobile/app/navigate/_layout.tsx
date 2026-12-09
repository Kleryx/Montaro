import { Stack } from 'expo-router';
import type { ReactNode } from 'react';

/** The title bar comes from the root stack (`navigate`); this stack only holds the screen. */
export default function NavigateLayout(): ReactNode {
  return <Stack screenOptions={{ headerShown: false }} />;
}
