'use client';

import { Badge, Button, Callout } from '@montaro/ui';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import { FlagButton } from '@/features/flag-content/FlagButton';
import { Link } from '@/i18n/navigation';
import { useSession } from '@/lib/session';

import {
  answerQuestion,
  askQuestion,
  type Badge as BadgeKind,
  deleteAnswer,
  deleteQuestion,
  fetchQuestions,
  MAX_ANSWER,
  MAX_QUESTION,
  MIN_ANSWER,
  MIN_QUESTION,
  type QaAnswer,
  type QaQuestion,
  qaErrorKey,
  questionsKey,
} from './api';
import { TextForm } from './TextForm';

const BADGE_TONE = { park_admin: 'brand', hut_keeper: 'accent', guide: 'neutral' } as const;

/** Questions and answers of one trail. The notice about community opinions is always shown. */
export function QaList({ slug }: { slug: string }) {
  const t = useTranslations('trail-qa');
  const queryClient = useQueryClient();
  const { user, status } = useSession();
  const query = useInfiniteQuery({
    queryKey: questionsKey(slug),
    queryFn: ({ pageParam, signal }) => fetchQuestions(slug, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data]);
  const refresh = () => queryClient.invalidateQueries({ queryKey: questionsKey(slug) });

  return (
    <section id="trail-qa" aria-labelledby="trail-qa-title" className="flex flex-col gap-4">
      <h2 id="trail-qa-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="text-sm text-text-muted">{t('notice')}</p>

      {status === 'authenticated' ? (
        <TextForm
          kind="ask"
          min={MIN_QUESTION}
          max={MAX_QUESTION}
          onSubmit={async (text) => {
            await askQuestion(slug, text);
            await refresh();
          }}
        />
      ) : status === 'anonymous' ? (
        <p>
          <Link href="/login" className="inline-flex min-h-11 items-center underline">
            {t('loginToAsk')}
          </Link>
        </p>
      ) : null}

      {query.isPending ? (
        <p role="status">{t('loading')}</p>
      ) : query.isError ? (
        <div className="flex flex-col gap-2">
          <p role="alert">{t('error')}</p>
          <Button variant="secondary" className="self-start" onClick={() => void query.refetch()}>
            {t('retry')}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <p>{t('empty')}</p>
      ) : (
        <ul aria-label={t('listLabel')} className="flex flex-col gap-4">
          {items.map((question) => (
            <QuestionItem
              key={question.id}
              question={question}
              userId={user?.id ?? null}
              onChanged={refresh}
            />
          ))}
        </ul>
      )}

      {query.hasNextPage ? (
        <Button
          variant="secondary"
          className="self-start"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? t('loadingMore') : t('loadMore')}
        </Button>
      ) : null}
    </section>
  );
}

function Meta({ name, createdAt }: { name: string; createdAt: string }) {
  const format = useFormatter();
  return (
    <p className="text-sm text-text-muted">
      <span className="font-medium text-text">{name}</span>
      {' · '}
      <time dateTime={createdAt}>
        {format.dateTime(new Date(createdAt), { dateStyle: 'medium' })}
      </time>
    </p>
  );
}

/** A delete button that asks for a confirmation before it calls the API. */
function DeleteButton({ label, onConfirm }: { label: string; onConfirm: () => Promise<unknown> }) {
  const t = useTranslations('trail-qa');
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);

  async function confirm() {
    setPending(true);
    setAlert(null);
    try {
      await onConfirm();
    } catch (failure) {
      setAlert(t(`errors.${qaErrorKey(failure)}`));
      setPending(false);
    }
  }

  if (!asking) {
    return (
      <Button variant="ghost" onClick={() => setAsking(true)} aria-label={label}>
        {t('delete')}
      </Button>
    );
  }
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span>{t('confirmDelete')}</span>
      <Button variant="danger" disabled={pending} onClick={() => void confirm()}>
        {t('confirm')}
      </Button>
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() => {
          setAsking(false);
          setAlert(null);
        }}
      >
        {t('cancel')}
      </Button>
      {alert ? <Callout variant="critical" title={alert} /> : null}
    </div>
  );
}

function QuestionItem({
  question,
  userId,
  onChanged,
}: {
  question: QaQuestion;
  userId: string | null;
  onChanged: () => Promise<unknown>;
}) {
  const t = useTranslations('trail-qa');
  const [answering, setAnswering] = useState(false);
  const titleId = `qa-question-${question.id}`;

  return (
    <li className="list-none">
      <article
        aria-labelledby={titleId}
        className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 text-text"
      >
        <header className="flex flex-col gap-1">
          <Meta name={question.author.display_name} createdAt={question.created_at} />
          <h3 id={titleId} className="text-base font-semibold whitespace-pre-line">
            {question.text}
          </h3>
        </header>

        {question.answers.length === 0 ? (
          <p className="text-sm text-text-muted">{t('noAnswers')}</p>
        ) : (
          <ul aria-label={t('answersLabel')} className="flex flex-col gap-2">
            {question.answers.map((answer) => (
              <AnswerItem key={answer.id} answer={answer} userId={userId} onChanged={onChanged} />
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {userId ? (
            <Button variant="secondary" onClick={() => setAnswering((open) => !open)}>
              {t('answer.open')}
            </Button>
          ) : null}
          {userId === question.author.id ? (
            <DeleteButton
              label={t('deleteQuestion')}
              onConfirm={async () => {
                await deleteQuestion(question.id);
                await onChanged();
              }}
            />
          ) : (
            <FlagButton target={{ type: 'question', id: question.id }} />
          )}
        </div>

        {answering ? (
          <TextForm
            kind="answer"
            min={MIN_ANSWER}
            max={MAX_ANSWER}
            onCancel={() => setAnswering(false)}
            onSubmit={async (text) => {
              await answerQuestion(question.id, text);
              await onChanged();
              setAnswering(false);
            }}
          />
        ) : null}
      </article>
    </li>
  );
}

function AnswerBadge({ badge }: { badge: BadgeKind }) {
  const t = useTranslations('trail-qa');
  return (
    <Badge tone={BADGE_TONE[badge]} className="self-start">
      {t(`badges.${badge}`)}
    </Badge>
  );
}

function AnswerItem({
  answer,
  userId,
  onChanged,
}: {
  answer: QaAnswer;
  userId: string | null;
  onChanged: () => Promise<unknown>;
}) {
  const t = useTranslations('trail-qa');
  return (
    <li className="list-none rounded-md bg-surface-muted p-2">
      <div className="flex flex-col gap-1">
        {answer.author_badge ? <AnswerBadge badge={answer.author_badge} /> : null}
        <Meta name={answer.author.display_name} createdAt={answer.created_at} />
        <p className="whitespace-pre-line">{answer.text}</p>
        <div className="flex flex-wrap items-center gap-2">
          {userId === answer.author.id ? (
            <DeleteButton
              label={t('deleteAnswer')}
              onConfirm={async () => {
                await deleteAnswer(answer.id);
                await onChanged();
              }}
            />
          ) : (
            <FlagButton target={{ type: 'answer', id: answer.id }} />
          )}
        </div>
      </div>
    </li>
  );
}
