import { redirect } from '@/i18n/navigation';

/** Old address of a tour (#1244): leads to `/tours/[id]`. */
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  redirect({ href: `/tours/${encodeURIComponent(id)}`, locale });
}
