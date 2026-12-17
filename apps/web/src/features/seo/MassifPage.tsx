import { markingLabel } from '@montaro/geo';

import type { TrailSummary } from '@/features/explore/api';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';

import { Faq } from './Faq';
import { breadcrumbList, faqPage } from './jsonld';
import { JsonLd } from './JsonLd';
import { MassifMap, type MassifPoint } from './MassifMap';
import type { MassifDetail } from './massif';
import { PAGE_MESSAGES } from './pageMessages';
import { localePath, massifUrl, siteUrl } from './site';
import { durationText, lengthText, massifFaq, massifIntro, metersText } from './text';

const MAX_PHOTOS = 12;

function trailPoints(trails: readonly TrailSummary[]): MassifPoint[] {
  const points: MassifPoint[] = [];
  for (const trail of trails) {
    const coordinates = trail.start?.coordinates;
    if (coordinates) points.push({ id: trail.id, kind: 'trail', position: [coordinates[0], coordinates[1]] });
  }
  return points;
}

/** The page of a massif, rendered on the server: text, tables and links need no JavaScript. */
export function MassifPage({
  massif,
  trails,
  locale,
}: {
  massif: MassifDetail;
  trails: readonly TrailSummary[];
  locale: Locale;
}) {
  const messages = PAGE_MESSAGES[locale];
  const unknown = messages.unknown;
  const longest = trails.reduce<TrailSummary | null>(
    (best, trail) =>
      trail.length_m !== null && (best === null || trail.length_m > (best.length_m ?? 0))
        ? trail
        : best,
    null,
  );
  const facts = {
    name: massif.name,
    trailCount: trails.length > 0 ? trails.length : massif.trail_count,
    maxEleM: massif.max_ele_m,
    huts: massif.huts,
    longest:
      longest && longest.length_m !== null
        ? { name: longest.name, length_m: longest.length_m }
        : null,
  };
  const intro = massifIntro(facts, locale);
  const faq = massifFaq(facts, locale);
  const crumbs = [
    { name: messages.breadcrumbHome, url: `${siteUrl()}${localePath(locale, '/')}` },
    { name: messages.breadcrumbTrails, url: `${siteUrl()}${localePath(locale, '/explore')}` },
    { name: massif.name, url: massifUrl(locale, massif.slug) },
  ];
  const photos = trails.filter((trail) => trail.cover).slice(0, MAX_PHOTOS);
  const points: MassifPoint[] = [
    ...trailPoints(trails),
    ...massif.huts.map<MassifPoint>((hut) => ({
      id: hut.id,
      kind: 'hut',
      position: [hut.geometry.coordinates[0], hut.geometry.coordinates[1]],
    })),
  ];
  const bbox =
    massif.bbox && massif.bbox.length === 4
      ? (massif.bbox as [number, number, number, number])
      : null;

  return (
    <>
      <JsonLd data={breadcrumbList(crumbs)} />
      <JsonLd data={faqPage(faq)} />
      <main className="mx-auto flex max-w-page flex-col gap-6 px-4 py-6">
        <nav aria-label="breadcrumb">
          <Link href="/explore" className="text-sm font-bold underline">
            {messages.backToTrails}
          </Link>
        </nav>
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-bold">{massif.name}</h1>
          {intro ? <p className="text-lg">{intro}</p> : null}
        </header>

        {points.length > 0 ? (
          <>
            <MassifMap points={points} bbox={bbox} label={messages.massifMapLabel} />
            <noscript>{messages.massifMapUnavailable}</noscript>
          </>
        ) : null}

        <section aria-labelledby="massif-trails" className="flex flex-col gap-3">
          <h2 id="massif-trails" className="text-xl font-bold">
            {messages.massifTrailsHeading}
          </h2>
          {trails.length === 0 ? (
            <p className="text-text-muted">{messages.massifNoTrails}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-border text-sm text-text-muted">
                    <th scope="col" className="py-2 pr-3">
                      {messages.massifTrailsHeading}
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      {messages.columnLength}
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      {messages.columnAscent}
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      {messages.columnDuration}
                    </th>
                    <th scope="col" className="py-2">
                      {messages.columnDifficulty}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {trails.map((trail) => (
                    <tr key={trail.id} className="border-b border-border align-top">
                      <th scope="row" className="py-2 pr-3 font-bold">
                        <Link href={`/trails/${encodeURIComponent(trail.slug)}`} className="underline">
                          {trail.name}
                        </Link>
                        {trail.marking &&
                        (trail.marking.shape !== 'unknown' || trail.marking.color !== 'unknown') ? (
                          <span className="block text-sm font-normal text-text-muted">
                            {markingLabel(trail.marking, locale)}
                          </span>
                        ) : null}
                      </th>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {trail.length_m === null ? unknown : lengthText(trail.length_m, locale)}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {trail.ascent_m === null ? unknown : metersText(trail.ascent_m, locale)}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {trail.duration_s === null ? unknown : durationText(trail.duration_s)}
                      </td>
                      <td className="py-2">
                        {[
                          trail.effort === null ? null : messages.effortOf(trail.effort),
                          trail.sac_scale_max ?? null,
                        ]
                          .filter((part): part is string => part !== null)
                          .join(', ') || unknown}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {massif.huts.length > 0 ? (
          <section aria-labelledby="massif-huts" className="flex flex-col gap-3">
            <h2 id="massif-huts" className="text-xl font-bold">
              {messages.massifHutsHeading}
            </h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {massif.huts.map((hut) => (
                <li key={hut.id} className="rounded-md border border-border bg-surface p-3">
                  <Link href={`/places/${encodeURIComponent(hut.id)}`} className="font-bold underline">
                    {hut.name ?? messages.unnamedHut}
                  </Link>
                  <span className="block text-sm text-text-muted">
                    {messages.hutCategory[hut.category] ?? hut.category}
                    {hut.ele_m === null ? '' : `, ${messages.hutElevation(metersText(hut.ele_m, locale))}`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {photos.length > 0 ? (
          <section aria-labelledby="massif-photos" className="flex flex-col gap-3">
            <h2 id="massif-photos" className="text-xl font-bold">
              {messages.massifPhotosHeading}
            </h2>
            <ul className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {photos.map((trail) =>
                trail.cover ? (
                  <li key={trail.id}>
                    <Link href={`/trails/${encodeURIComponent(trail.slug)}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={trail.cover.urls.thumb_400}
                        alt={trail.cover.alt_text ?? messages.photoAlt(trail.name)}
                        loading="lazy"
                        className="aspect-[4/3] w-full rounded-md object-cover"
                      />
                    </Link>
                  </li>
                ) : null,
              )}
            </ul>
          </section>
        ) : null}

        <Faq heading={messages.faqHeading} items={faq} />

        <p className="text-sm text-text-muted">{messages.massifNote}</p>
        <p className="text-sm text-text-muted">{messages.osmAttribution}</p>
      </main>
    </>
  );
}
