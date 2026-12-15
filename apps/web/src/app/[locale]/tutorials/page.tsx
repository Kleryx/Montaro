import { setRequestLocale } from 'next-intl/server';

import { TutorialsPage } from '@/features/tutorials/TutorialsPage';

export const metadata = { title: 'Tutoriale · Muntaro' };

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <TutorialsPage />;
}
