import { redirect } from '@/i18n/navigation';

/** Old address of the tour form (#1244): leads to `/tours/new`. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect({ href: '/tours/new', locale });
}
