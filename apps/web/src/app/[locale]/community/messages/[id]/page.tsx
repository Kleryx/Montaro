import { setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';

import { MessagesPage } from '@/features/community/messages/MessagesPage';

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return (
    <Suspense>
      <MessagesPage conversationId={decodeURIComponent(id)} />
    </Suspense>
  );
}
