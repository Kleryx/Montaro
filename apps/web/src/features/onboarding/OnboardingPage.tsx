'use client';

import { buttonVariants, Button, Callout, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { fetchTrailPage } from '../explore/api';
import { TrailCard } from '../explore/TrailCard';
import { AreaPicker } from '../explore-filters/AreaPicker';

import {
  type Answers,
  answersToQuery,
  clearAnswers,
  DURATIONS,
  EMPTY_ANSWERS,
  EXPERIENCES,
  isComplete,
  loadAnswers,
  saveAnswers,
  TRANSPORTS,
} from './answers';

function Question<T extends string>({
  name,
  legend,
  values,
  value,
  onChange,
  labelOf,
}: {
  name: string;
  legend: string;
  values: readonly T[];
  value: T | null;
  onChange: (value: T) => void;
  labelOf: (value: T) => string;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-base font-semibold">{legend}</legend>
      {values.map((option) => (
        <label
          key={option}
          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border px-3 has-[:checked]:border-brand has-[:checked]:bg-surface-muted has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand"
        >
          <input
            type="radio"
            name={name}
            value={option}
            checked={value === option}
            onChange={() => onChange(option)}
            className="size-5"
          />
          <span>{labelOf(option)}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** `/start`: three simple questions lead to trails picked by data and to the guides to read first. */
export function OnboardingPage() {
  const t = useTranslations('onboarding');
  const base = useId();
  const [answers, setAnswers] = useState<Answers>(EMPTY_ANSWERS);
  const [loaded, setLoaded] = useState(false);

  // Read after mount: the server render and the first client render must both be empty.
  useEffect(() => {
    setAnswers(loadAnswers());
    setLoaded(true);
  }, []);

  const update = (patch: Partial<Answers>) => {
    const next = { ...answers, ...patch };
    setAnswers(next);
    saveAnswers(next);
  };
  const reset = () => {
    clearAnswers();
    setAnswers(EMPTY_ANSWERS);
  };

  const complete = isComplete(answers);
  const query = answersToQuery(answers);
  const results = useQuery({
    queryKey: ['onboarding-trails', query],
    queryFn: ({ signal }) => fetchTrailPage(query, null, signal),
    enabled: loaded && complete,
  });
  const items = results.data?.items ?? [];

  let body;
  if (!complete) {
    body = <p className="text-text-muted">{t('results.incomplete')}</p>;
  } else if (results.isPending) {
    body = <Skeleton className="h-40" label={t('results.loading')} />;
  } else if (results.isError) {
    body = <Callout variant="critical" title={t('results.error')} />;
  } else if (items.length === 0) {
    body = <p>{t('results.empty')}</p>;
  } else {
    body = (
      <ul className="flex flex-col gap-3">
        {items.map((trail) => (
          <li key={trail.id} className="flex list-none flex-col gap-1">
            <ul>
              <TrailCard trail={trail} />
            </ul>
            <div className="flex flex-wrap gap-x-4 text-sm">
              <Link
                href={`/trails/${encodeURIComponent(trail.slug)}#pre-departure`}
                className="inline-flex min-h-11 items-center underline"
              >
                {t('results.preDeparture')}
              </Link>
              {answers.transport === 'train' ? (
                <Link
                  href={`/trails/${encodeURIComponent(trail.slug)}#transit`}
                  className="inline-flex min-h-11 items-center underline"
                >
                  {t('results.transit')}
                </Link>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 p-4">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">{t('title')}</h1>
        <p className="text-text-muted">{t('intro')}</p>
      </header>

      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => event.preventDefault()}
        aria-label={t('questions.label')}
      >
        <Question
          name={`${base}-experience`}
          legend={t('experience.legend')}
          values={EXPERIENCES}
          value={answers.experience}
          onChange={(experience) => update({ experience })}
          labelOf={(v) => t(`experience.${v}`)}
        />
        <Question
          name={`${base}-duration`}
          legend={t('duration.legend')}
          values={DURATIONS}
          value={answers.duration}
          onChange={(duration) => update({ duration })}
          labelOf={(v) => t(`duration.${v}`)}
        />
        <AreaPicker
          areaId={answers.area?.id ?? null}
          areaName={answers.area?.name ?? null}
          onChange={(area) => update({ area })}
        />
        <Question
          name={`${base}-transport`}
          legend={t('transport.legend')}
          values={TRANSPORTS}
          value={answers.transport}
          onChange={(transport) => update({ transport })}
          labelOf={(v) => t(`transport.${v}`)}
        />
        <div>
          <Button type="button" variant="ghost" onClick={reset}>
            {t('reset')}
          </Button>
        </div>
      </form>

      <section aria-labelledby={`${base}-results`} className="flex flex-col gap-3">
        <h2 id={`${base}-results`} className="text-2xl font-semibold">
          {t('results.title')}
        </h2>
        <p className="text-sm text-text-muted">{t('disclaimer')}</p>
        <div aria-live="polite">{body}</div>
        {complete && results.isSuccess && items.length > 0 ? (
          <p className="text-sm text-text-muted">{t('results.count', { count: items.length })}</p>
        ) : null}
      </section>

      <section aria-labelledby={`${base}-guides`} className="flex flex-col gap-2">
        <h2 id={`${base}-guides`} className="text-2xl font-semibold">
          {t('guides.title')}
        </h2>
        <div className="flex flex-wrap gap-3">
          <Link href="/learn/marcaje" className={buttonVariants({ variant: 'secondary' })}>
            {t('guides.marking')}
          </Link>
          <Link href="/learn/primul-traseu" className={buttonVariants({ variant: 'secondary' })}>
            {t('guides.firstHike')}
          </Link>
        </div>
      </section>
    </div>
  );
}
