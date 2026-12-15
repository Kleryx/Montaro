import { redirect } from '@/i18n/navigation';

/** Hidden page (#1236): groups are gone from the app; the old address leads to `/explore`. */
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale } = await params;
  redirect({ href: '/explore', locale });
}
