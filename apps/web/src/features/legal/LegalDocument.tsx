import { Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { CookieTable } from './CookieTable';
import { renderMarkdown } from './markdown';
import type { LegalSource } from './parse';
import type { LegalDocSlug } from './version';

export function LegalDocument({ slug, document }: { slug: LegalDocSlug; document: LegalSource }) {
  const t = useTranslations('legal');
  const { meta, body } = document;
  return (
    <article className="mx-auto max-w-page-narrow py-6">
      <h1 className="text-3xl font-bold">{meta.title}</h1>
      <p className="mt-2 text-sm text-text-muted">
        {t('meta', {
          version: meta.version,
          date: meta.effectiveDate ?? t('unknownDate'),
        })}
      </p>
      {meta.status === 'draft' ? (
        <Callout variant="warning" title={t('draftBanner.title')} className="mt-4">
          {t('draftBanner.text')}
        </Callout>
      ) : null}
      <div className="mt-4">{renderMarkdown(body)}</div>
      {slug === 'cookies' ? <CookieTable /> : null}
    </article>
  );
}
