'use client';

import { ErrorState } from '@/components/ErrorState';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <ErrorState onRetry={reset} />;
}
