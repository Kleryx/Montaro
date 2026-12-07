import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';

import { loadLegalDocument } from '@/features/legal/documents';
import { LegalDocument } from '@/features/legal/LegalDocument';
import { isLegalDoc, LEGAL_DOCS } from '@/features/legal/version';
import { routing } from '@/i18n/routing';

export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.flatMap((locale) => LEGAL_DOCS.map((doc) => ({ locale, doc })));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; doc: string }>;
}) {
  const { locale, doc } = await params;
  if (!isLegalDoc(doc)) return {};
  return { title: `${loadLegalDocument(doc, locale).meta.title} · Montaro` };
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; doc: string }>;
}) {
  const { locale, doc } = await params;
  setRequestLocale(locale);
  if (!isLegalDoc(doc)) notFound();
  return <LegalDocument slug={doc} document={loadLegalDocument(doc, locale)} />;
}
