import type { MetadataRoute } from 'next';
import { connection } from 'next/server';

import { trailSitemap } from '@/features/seo/sitemap';

/** Regenerated once a day. */
export const revalidate = 86400;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  try {
    return await trailSitemap();
  } catch (error) {
    // The build has no API to ask: make the route dynamic instead of caching an empty sitemap.
    if (process.env.NEXT_PHASE === 'phase-production-build') await connection();
    throw error;
  }
}
