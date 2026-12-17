import { Stack, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { ConversationScreen } from '@/features/more/community-screens';

export default function Screen(): ReactNode {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  return (
    <>
      {title ? <Stack.Screen options={{ title }} /> : null}
      <ConversationScreen id={id ?? ''} />
    </>
  );
}
