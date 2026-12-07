import { setRequestLocale } from 'next-intl/server';

import { loadOrganizations } from '@/features/support-orgs/load';
import { SupportOrgs } from '@/features/support-orgs/SupportOrgs';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SupportOrgs organizations={await loadOrganizations()} />;
}
