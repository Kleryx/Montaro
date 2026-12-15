import { redirect } from '@/i18n/navigation';

/** The public group tours became guided tours (#1244): the old address leads to `/tours`. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect({ href: '/tours', locale });
}
