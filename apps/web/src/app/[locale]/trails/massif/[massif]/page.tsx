import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';

import { MassifPage } from '@/features/seo/MassifPage';
import { loadMassif } from '@/features/seo/massif';
import { buildMassifMetadata } from '@/features/seo/metadata';
import { PAGE_MESSAGES } from '@/features/seo/pageMessages';
import { toLocale } from '@/features/seo/site';

type Params = Promise<{ locale: string; massif: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { locale, massif } = await params;
  return buildMassifMetadata(massif, toLocale(locale), await loadMassif(massif));
}

export default async function Page({ params }: { params: Params }) {
  const { locale: rawLocale, massif: slug } = await params;
  setRequestLocale(rawLocale);
  const locale = toLocale(rawLocale);
  const loaded = await loadMassif(slug);
  if (loaded.kind === 'missing') notFound();
  if (loaded.kind === 'unavailable') {
    return (
      <main className="mx-auto max-w-page px-4 py-6">
        <p role="alert">{PAGE_MESSAGES[locale].massifUnavailable}</p>
      </main>
    );
  }
  return <MassifPage massif={loaded.massif} trails={loaded.trails} locale={locale} />;
}
