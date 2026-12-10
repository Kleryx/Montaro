import { redirect } from '@/i18n/navigation';

/** The old "Supporter" page: Montaro Plus plans now live at `/pricing` (ADR 0004). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect({ href: '/pricing', locale });
}
