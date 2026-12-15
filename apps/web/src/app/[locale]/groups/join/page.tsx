import { redirect } from '@/i18n/navigation';

/** Hidden page (#1236): the code stays, but the old address leads to `/explore`, not to a 404. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect({ href: '/explore', locale });
}
