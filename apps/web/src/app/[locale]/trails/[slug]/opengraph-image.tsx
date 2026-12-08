import { OG_SIZE, renderTrailImage } from '@/features/seo/OgImage';
import { SEO_MESSAGES } from '@/features/seo/messages';
import { toLocale } from '@/features/seo/site';
import { loadTrail } from '@/features/trail-page/load';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = SEO_MESSAGES.ro.brand;

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  return renderTrailImage(await loadTrail(slug), toLocale(locale));
}
