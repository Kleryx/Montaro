import { setRequestLocale } from 'next-intl/server';

import { redirect } from '@/i18n/navigation';

/** The news page became Blogs (#1240): `/news` leads to `/blog`. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  redirect({ href: '/blog', locale });
}
