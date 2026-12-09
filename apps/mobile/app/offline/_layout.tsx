import { Stack } from 'expo-router';
import type { ReactNode } from 'react';

/** The parent stack already shows the header ("Offline maps"); these screens add no second one. */
export default function OfflineLayout(): ReactNode {
  return <Stack screenOptions={{ headerShown: false }} />;
}
