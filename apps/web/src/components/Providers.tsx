'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { SearchPaletteProvider } from '@/features/search/SearchPaletteProvider';
import { makeQueryClient } from '@/lib/query-client';

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <SearchPaletteProvider>{children}</SearchPaletteProvider>
    </QueryClientProvider>
  );
}
