import { setRequestLocale } from 'next-intl/server';

import { PublicPlanPage } from '@/features/planner-save/PublicPlanPage';

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  return <PublicPlanPage token={token} />;
}
