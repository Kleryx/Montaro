import { setRequestLocale } from 'next-intl/server';

import { TopicPage } from '@/features/community/clubs/TopicPage';

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string; topicId: string }>;
}) {
  const { locale, id, topicId } = await params;
  setRequestLocale(locale);
  return <TopicPage id={decodeURIComponent(id)} topicId={decodeURIComponent(topicId)} />;
}
