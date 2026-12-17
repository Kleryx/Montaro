import { Link } from '@/i18n/navigation';
import type { TrailDetail } from '@/features/trail-page/api';
import type { Locale } from '@/i18n/routing';

import { Faq } from './Faq';
import { breadcrumbList, faqPage, trailCrumbs, trailEntity } from './jsonld';
import { JsonLd } from './JsonLd';
import { massifSlug } from './massif';
import { PAGE_MESSAGES } from './pageMessages';
import { trailFaq, trailIntro } from './text';

/**
 * What the search engines read on a trail page, rendered on the server: the introduction written
 * from the data, the questions, the link to the massif and the three JSON-LD blocks.
 */
export function TrailSeoText({ trail, locale }: { trail: TrailDetail; locale: Locale }) {
  const messages = PAGE_MESSAGES[locale];
  const intro = trailIntro(trail, locale);
  const faq = trailFaq(trail, locale);
  const massifs = trail.areas.filter(
    (area) => area.kind === 'massif' && area.name && massifSlug(area.name),
  );
  return (
    <>
      <JsonLd data={trailEntity(trail, locale)} />
      <JsonLd data={breadcrumbList(trailCrumbs(trail, locale))} />
      <JsonLd data={faqPage(faq)} />
      <section className="mx-auto mt-8 flex max-w-page-narrow flex-col gap-4 px-4 pb-8">
        {intro || massifs.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h2 className="text-xl font-bold">{messages.trailSeoHeading}</h2>
            {intro ? <p>{intro}</p> : null}
            {massifs.length > 0 ? (
              <p>
                {massifs.map((area, index) => (
                  <span key={area.id}>
                    {index > 0 ? ', ' : ''}
                    <Link
                      href={`/trails/massif/${encodeURIComponent(massifSlug(area.name as string))}`}
                      className="font-bold underline"
                    >
                      {area.name}
                    </Link>
                  </span>
                ))}
              </p>
            ) : null}
          </div>
        ) : null}
        <Faq heading={messages.faqHeading} items={faq} />
      </section>
    </>
  );
}
