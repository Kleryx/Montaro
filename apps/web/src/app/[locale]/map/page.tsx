import { setRequestLocale } from 'next-intl/server';

import { MapView } from '@/features/map';
import { MapLayers } from '@/features/map-layers';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <div className="h-[70dvh]">
      <MapView syncUrl controls={<MapLayers />} />
    </div>
  );
}
