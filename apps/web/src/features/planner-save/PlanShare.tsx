'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { TripForm } from '@/features/trip-plans/TripForm';
import { TripList } from '@/features/trip-plans/TripList';
import { ApiError } from '@/lib/api';

import {
  fetchShares,
  LINK_DAYS,
  type Person,
  searchPeople,
  sharePlan,
  sharesKey,
  startLink,
  stopLink,
  unsharePlan,
} from './shareApi';

const MIN_QUERY = 3;

function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'network_error') return 'offline';
    if (error.code === 'share_limit_reached') return 'limit';
    if (error.code === 'rate_limited') return 'rateLimited';
    if (error.status === 404) return 'notFound';
  }
  return 'failed';
}

/** Share a saved plan: with accounts of the app, through a secret link, and the safety contact. */
export function PlanShare({ planId }: { planId: string }) {
  const t = useTranslations('plan-share');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const key = sharesKey(planId);
  const shares = useQuery({ queryKey: key, queryFn: ({ signal }) => fetchShares(planId, signal) });

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Person[] | null>(null);
  const [days, setDays] = useState<number>(7);
  const [newUrl, setNewUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null);

  const search = useMutation({
    mutationFn: (text: string) => searchPeople(text),
    onSuccess: (data) => setResults(data.items),
  });
  const add = useMutation({
    mutationFn: (person: Person) => sharePlan(planId, person.id),
    onSuccess: (data) => {
      queryClient.setQueryData(key, data);
      setResults(null);
      setQuery('');
    },
  });
  const remove = useMutation({
    mutationFn: (person: Person) => unsharePlan(planId, person.id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  const start = useMutation({
    mutationFn: () => startLink(planId, days),
    onSuccess: (link) => {
      setNewUrl(link.url);
      setCopied(null);
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
  const stop = useMutation({
    mutationFn: () => stopLink(planId),
    onSuccess: () => {
      setNewUrl(null);
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    if (query.trim().length >= MIN_QUERY) search.mutate(query.trim());
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied('done');
    } catch {
      setCopied('failed');
    }
  }

  const failure = [search, add, remove, start, stop].find((m) => m.isError)?.error ?? null;
  const people = shares.data?.people ?? [];
  const link = shares.data?.link;

  return (
    <section aria-labelledby="plan-share-heading" className="space-y-4">
      <h2 id="plan-share-heading" className="text-lg font-semibold">
        {t('title')}
      </h2>
      <p className="text-sm text-text-muted">{t('privateByDefault')}</p>
      {shares.isError ? <Callout variant="critical" title={t('errors.loadFailed')} /> : null}
      {failure ? <Callout variant="critical" title={t(`errors.${errorKey(failure)}`)} /> : null}

      <div className="space-y-2">
        <h3 className="font-semibold">{t('people.title')}</h3>
        <form onSubmit={submitSearch} className="flex flex-wrap items-end gap-2" noValidate>
          <Input
            label={t('people.search')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Button type="submit" variant="secondary" disabled={query.trim().length < MIN_QUERY}>
            {t('people.find')}
          </Button>
        </form>
        <p className="text-sm text-text-muted">{t('people.hint', { min: MIN_QUERY })}</p>
        {results !== null ? (
          results.length === 0 ? (
            <p role="status">{t('people.none')}</p>
          ) : (
            <ul aria-label={t('people.results')} className="space-y-1">
              {results.map((person) => (
                <li key={person.id} className="flex items-center justify-between gap-2">
                  <span>{person.display_name}</span>
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={t('people.sendLabel', { name: person.display_name })}
                    disabled={add.isPending}
                    onClick={() => add.mutate(person)}
                  >
                    {t('people.send')}
                  </Button>
                </li>
              ))}
            </ul>
          )
        ) : null}
        {people.length > 0 ? (
          <ul aria-label={t('people.sharedWith')} className="space-y-1">
            {people.map((person) => (
              <li key={person.id} className="flex items-center justify-between gap-2">
                <span>{person.display_name}</span>
                <Button
                  type="button"
                  variant="secondary"
                  aria-label={t('people.stopLabel', { name: person.display_name })}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(person)}
                >
                  {t('people.stop')}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">{t('people.empty')}</p>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="font-semibold">{t('link.title')}</h3>
        <p className="text-sm text-text-muted">{t('link.explanation')}</p>
        {link?.active && link.expires_at ? (
          <p role="status">
            {t('link.active', {
              date: format.dateTime(new Date(link.expires_at), {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            })}
          </p>
        ) : (
          <p className="text-sm text-text-muted">{t('link.inactive')}</p>
        )}
        {newUrl ? (
          <div className="space-y-2">
            <p className="text-sm break-all">{newUrl}</p>
            <p className="text-sm text-text-muted">{t('link.onlyNow')}</p>
            <Button type="button" variant="secondary" onClick={() => void copy(newUrl)}>
              {copied === 'done' ? t('link.copied') : t('link.copy')}
            </Button>
            {copied === 'failed' ? (
              <p role="alert" className="text-sm font-medium text-critical-text">
                {t('errors.copyFailed')}
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t('link.expiresIn')}
            <select
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
              className="min-h-11 rounded-md border border-border-strong bg-surface px-2 text-base"
            >
              {LINK_DAYS.map((d) => (
                <option key={d} value={d}>
                  {t('link.days', { count: d })}
                </option>
              ))}
            </select>
          </label>
          <Button type="button" disabled={start.isPending} onClick={() => start.mutate()}>
            {link?.active ? t('link.replace') : t('link.create')}
          </Button>
          {link?.active ? (
            <Button
              type="button"
              variant="secondary"
              disabled={stop.isPending}
              onClick={() => stop.mutate()}
            >
              {t('link.stop')}
            </Button>
          ) : null}
        </div>
      </div>

      <details className="space-y-3 rounded-lg border border-border p-3">
        <summary className="min-h-11 cursor-pointer font-semibold">{t('safety.title')}</summary>
        <p className="text-sm text-text-muted">{t('safety.explanation')}</p>
        <TripForm planId={planId} />
        <TripList />
      </details>
    </section>
  );
}
