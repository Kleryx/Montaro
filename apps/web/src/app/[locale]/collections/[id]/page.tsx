import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';

import { CollectionPage } from '@/features/collections/CollectionPage';

// A collection shared by link is not meant to be found by search engines.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <CollectionPage id={id} />;
}
