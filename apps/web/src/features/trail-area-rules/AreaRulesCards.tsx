'use client';

import { UnknownValue } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import { type AreaRules, areaRulesKey, fetchAreaRules, type Rules } from './api';

const RULES = ['dogs', 'camping', 'fires', 'drones', 'fee'] as const;

/** Icons are decorative: every rule also has its name and value as text. */
const ICONS: Record<(typeof RULES)[number], string> = {
  dogs: '🐕',
  camping: '⛺',
  fires: '🔥',
  drones: '🛸',
  fee: '🎟️',
};

/** One card per protected area the trail crosses. */
export function AreaRulesCards({ slug }: { slug: string }) {
  const t = useTranslations('area-rules');
  const query = useQuery({
    queryKey: areaRulesKey(slug),
    queryFn: ({ signal }) => fetchAreaRules(slug, signal),
  });

  if (query.isPending) return null;
  if (query.isError) {
    return (
      <section aria-labelledby="area-rules-title" className="flex flex-col gap-2">
        <h2 id="area-rules-title" className="text-xl font-semibold">
          {t('title')}
        </h2>
        <p role="alert">{t('error')}</p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="min-h-11 min-w-11 self-start rounded-md border border-border px-4 font-medium"
        >
          {t('retry')}
        </button>
      </section>
    );
  }
  if (query.data.items.length === 0) return null;

  return (
    <section aria-labelledby="area-rules-title" className="flex flex-col gap-3">
      <h2 id="area-rules-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="text-sm text-text-muted">{t('notice')}</p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {query.data.items.map((area) => (
          <AreaCard key={area.area_id} area={area} />
        ))}
      </ul>
    </section>
  );
}

function AreaCard({ area }: { area: AreaRules }) {
  const t = useTranslations('area-rules');
  const locale = useLocale();
  const format = useFormatter();
  const { rules } = area;
  const other = otherRules(rules, locale);
  const titleId = `area-rules-${area.area_id}`;

  return (
    <li className="min-w-0">
      {/* Long words wrap inside the card instead of running out of it. */}
      <article
        aria-labelledby={titleId}
        className="flex h-full min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4 [overflow-wrap:anywhere]"
      >
        <h3 id={titleId} className="text-lg font-semibold">
          {area.name}
        </h3>
        <dl className="flex flex-col gap-2">
          {RULES.map((rule) => (
            <div key={rule} className="flex flex-wrap items-start gap-x-3 gap-y-1">
              <span aria-hidden="true" className="w-6 text-center text-xl">
                {ICONS[rule]}
              </span>
              <dt className="w-20 shrink-0 font-medium">{t(`rules.${rule}`)}</dt>
              <dd className="min-w-0 flex-1 basis-24">
                {rules[rule] === 'unknown' ? (
                  <UnknownValue label={t('unknown')} />
                ) : (
                  t(`values.${rule}.${rules[rule]}`)
                )}
                {rule === 'fee' && rules.fee_note ? (
                  <span className="block text-sm text-text-muted">{rules.fee_note}</span>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
        {other ? (
          <p className="text-sm">
            <span className="font-medium">{t('other')}: </span>
            <span lang={other.lang}>{other.text}</span>
          </p>
        ) : null}
        <p className="mt-auto text-sm text-text-muted">
          {rules.source_url && rules.verified_at ? (
            <>
              <a
                href={rules.source_url}
                rel="noopener noreferrer"
                target="_blank"
                className="inline-flex min-h-11 items-center underline underline-offset-4"
              >
                {t('source')}
              </a>
              {' · '}
              {t('verifiedAt', {
                date: format.dateTime(new Date(rules.verified_at), { dateStyle: 'long' }),
              })}
            </>
          ) : (
            t('noSource')
          )}
        </p>
      </article>
    </li>
  );
}

/** The free-text rules in the page language, or in Romanian when there is no translation. */
function otherRules(rules: Rules, locale: string): { text: string; lang: string } | null {
  if (locale === 'en' && rules.other_en) return { text: rules.other_en, lang: 'en' };
  return rules.other_ro ? { text: rules.other_ro, lang: 'ro' } : null;
}
