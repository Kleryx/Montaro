import { setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';

import { PostPage } from '@/features/community/PostPage';

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return (
    <Suspense>
      <PostPage id={id} />
    </Suspense>
  );
}
