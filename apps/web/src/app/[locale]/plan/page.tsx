import { setRequestLocale } from 'next-intl/server';

import { PlannerPage } from '@/features/planner/PlannerPage';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ from_trail?: string | string[] }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { from_trail: fromTrail } = await searchParams;
  return <PlannerPage fromTrail={(Array.isArray(fromTrail) ? fromTrail[0] : fromTrail) ?? null} />;
}
