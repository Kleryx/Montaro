import { Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import type { Guide } from './content';
import { renderGuide } from './markdown';

export function GuideArticle({ guide }: { guide: Guide }) {
  const t = useTranslations('learn');
  return (
    <article className="mx-auto max-w-page-narrow py-6">
      <h1 className="text-3xl font-bold">{guide.title}</h1>
      {guide.reviewedBy ? (
        <p className="mt-2 text-sm text-text-muted">
          {t('reviewed', { by: guide.reviewedBy, date: guide.reviewedAt ?? t('unknownDate') })}
        </p>
      ) : (
        <Callout variant="warning" title={t('draftBanner')} className="mt-4">
          {t('draftBannerText')}
        </Callout>
      )}
      <div className="mt-4">{renderGuide(guide.body, guide.lang, {
          also: t('glossary.also'),
          translation: t('glossary.translation'),
        })}</div>
      <section aria-labelledby="guide-sources" className="mt-10">
        <h2 id="guide-sources" className="text-xl font-semibold">
          {t('sources')}
        </h2>
        <ul className="mt-3 list-disc space-y-1 pl-6">
          {guide.sources.map((source) => (
            <li key={source.url}>
              <a href={source.url} className="underline" rel="noopener noreferrer">
                {source.title}
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-text-muted">
          {t('sourcesChecked', { date: guide.sourcesCheckedAt ?? t('unknownDate') })}
        </p>
      </section>
    </article>
  );
}
