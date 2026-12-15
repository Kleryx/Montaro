import { setRequestLocale } from 'next-intl/server';

import { redirect } from '@/i18n/navigation';

/** Trip plans are now plans in the planner (#1243): the safety contact is set when sharing. */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ plan?: string | string[] }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { plan } = await searchParams;
  const id = Array.isArray(plan) ? plan[0] : plan;
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id ?? '');
  redirect({ href: valid ? `/plan?plan=${id}` : '/plan', locale });
}
