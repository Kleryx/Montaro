'use client';

import { Badge, Button, Callout, EmptyState, Select } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter } from 'next-intl';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';

import { fetchMassifs, fetchVerified, massifsKey, type VerifiedGuide, verifiedKey } from './api';
import { fill, useCopy, useLocaleCode } from './copy';

function GuideCard({ guide }: { guide: VerifiedGuide }) {
  const c = useCopy();
  const locale = useLocaleCode();
  const format = useFormatter();
  const names = new Intl.DisplayNames([locale], { type: 'language' });
  const languages = guide.languages.map((code) => names.of(code) ?? code).join(', ');
  const areas = guide.areas.length ? guide.areas.map((a) => a.name).join(', ') : c.unknown;
  const date = format.dateTime(new Date(guide.verified_at), { dateStyle: 'long' });
  return (
    <li className="flex flex-col gap-1 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-semibold">{guide.display_name}</h3>
        <Badge tone="brand">{c.verified}</Badge>
      </div>
      <p className="text-sm text-text-muted">{fill(c.verifiedOn, { date })}</p>
      {guide.bio ? <p className="whitespace-pre-line">{guide.bio}</p> : null}
      <p className="text-sm">{fill(c.list.areas, { value: areas })}</p>
      <p className="text-sm">{fill(c.list.languages, { value: languages })}</p>
      <p className="text-sm">{fill(c.list.experience, { count: guide.years_experience })}</p>
      <p className="text-sm">{fill(c.list.certification, { value: guide.certification_label })}</p>
      <p className="text-sm">
        {guide.contact_url ? (
          <a
            href={guide.contact_url}
            rel="noopener noreferrer nofollow ugc"
            target="_blank"
            className="inline-flex min-h-11 items-center break-all underline"
          >
            {c.list.contactLink}
          </a>
        ) : (
          c.list.noContact
        )}
      </p>
    </li>
  );
}

/** `/guides/verified`: guides an admin verified and who chose to be listed. */
export function VerifiedGuides() {
  const c = useCopy();
  const [areaId, setAreaId] = useState<string | null>(null);
  const massifs = useQuery({ queryKey: massifsKey, queryFn: ({ signal }) => fetchMassifs(signal) });
  const query = useQuery({
    queryKey: verifiedKey(areaId),
    queryFn: ({ signal }) => fetchVerified(areaId, signal),
  });
  return (
    <div className="mx-auto flex max-w-page flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">{c.list.title}</h1>
      <p>{c.list.intro}</p>
      <Callout variant="info" title={c.disclaimer} />
      <Select
        label={c.list.area}
        value={areaId ?? ''}
        onValueChange={(value) => setAreaId(value || null)}
        disabled={!massifs.data}
        options={[
          { value: '', label: c.list.allAreas },
          ...(massifs.data?.items ?? []).map((a) => ({ value: a.id, label: a.name })),
        ]}
      />
      <section aria-busy={query.isFetching}>
        {query.isPending ? (
          <p role="status">{c.loading}</p>
        ) : query.isError ? (
          <div className="flex flex-col gap-3">
            <Callout variant="critical" title={c.list.error} />
            <Button onClick={() => void query.refetch()}>{c.retry}</Button>
          </div>
        ) : query.data.length === 0 ? (
          <EmptyState
            title={areaId === null ? c.list.empty : c.list.emptyArea}
            headingLevel={3}
            illustration="/illustrations/groups.svg"
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {query.data.map((guide) => (
              <GuideCard key={guide.id} guide={guide} />
            ))}
          </ul>
        )}
      </section>
      <Link href="/guides/apply" className="inline-flex min-h-11 items-center underline">
        {c.list.apply}
      </Link>
    </div>
  );
}
