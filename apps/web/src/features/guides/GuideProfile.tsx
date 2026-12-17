'use client';

import { Button, Callout, Card } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { type GuideProfile, fetchGuide, guideKey } from './api';
import { GuidesDisclaimer } from './Disclaimer';
import { GuideTours } from './GuideTours';
import { useLanguageNames } from './languages';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
      <dt className="font-medium sm:w-48">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Loaded({ guide }: { guide: GuideProfile }) {
  const t = useTranslations('guides');
  const languages = useLanguageNames();
  const unknown = t('unknown');
  return (
    <>
      <h1 className="text-2xl font-bold">{guide.display_name}</h1>
      <GuidesDisclaimer />
      {guide.bio ? <p className="whitespace-pre-line">{guide.bio}</p> : null}
      <Card title={t('profile.details')} headingLevel={2}>
        <dl className="flex flex-col gap-3">
          <Fact label={t('profile.areas')}>
            {guide.areas.length ? guide.areas.map((a) => a.name).join(', ') : unknown}
          </Fact>
          <Fact label={t('profile.languages')}>{languages(guide.languages)}</Fact>
          <Fact label={t('profile.certifications')}>
            <span className="whitespace-pre-line">{guide.certifications_text}</span>
          </Fact>
          <Fact label={t('profile.contact')}>
            {guide.contact_url ? (
              <a
                href={guide.contact_url}
                rel="noopener noreferrer nofollow ugc"
                target="_blank"
                className="inline-flex min-h-11 items-center break-all underline"
              >
                {t('profile.contactLink', { url: guide.contact_url })}
              </a>
            ) : (
              unknown
            )}
          </Fact>
        </dl>
      </Card>
      <GuideTours id={guide.user_id} />
      <p className="text-sm text-text-muted">{t('profile.external')}</p>
    </>
  );
}

/** `/guides/[id]`: the public profile of one verified guide. */
export function GuideProfilePage({ id }: { id: string }) {
  const t = useTranslations('guides');
  const query = useQuery({
    queryKey: guideKey(id),
    queryFn: ({ signal }) => fetchGuide(id, signal),
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });

  let body: ReactNode;
  if (query.isPending) body = <p role="status">{t('loading')}</p>;
  else if (query.isError) {
    const missing =
      query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 422);
    body = missing ? (
      <>
        <h1 className="text-2xl font-bold">{t('errors.notFoundTitle')}</h1>
        <Callout variant="warning" title={t('errors.notFound')} />
      </>
    ) : (
      <>
        <h1 className="text-2xl font-bold">{t('errors.profileTitle')}</h1>
        <Callout variant="critical" title={t('errors.profile')} />
        <Button onClick={() => void query.refetch()}>{t('retry')}</Button>
      </>
    );
  } else body = <Loaded guide={query.data} />;

  return (
    <div className="mx-auto flex max-w-page flex-col gap-4 p-4">
      <Link href="/guides" className="inline-flex min-h-11 items-center underline">
        {t('profile.back')}
      </Link>
      {body}
    </div>
  );
}
