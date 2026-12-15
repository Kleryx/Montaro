import { setRequestLocale } from 'next-intl/server';

import { redirect } from '@/i18n/navigation';

/** `/trips/<id>` leads to the planner (#1243). */
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  redirect({ href: '/plan', locale });
}
