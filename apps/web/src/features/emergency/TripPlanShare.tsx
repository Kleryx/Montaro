'use client';

import { Button, Input } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { listTripPlans, tripPlansKey } from '../trip-plans/client';
import type { TripPlan } from '../trip-plans/schemas';
import { smsLink, whatsappLink } from './live';

const ACTIVE = new Set(['active', 'overdue_notified']);

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  );
}

/** A plan counts when it is active and either starts today or is already under way. */
export function isCurrentPlan(plan: TripPlan, now: Date): boolean {
  if (!ACTIVE.has(plan.status)) return false;
  const start = new Date(plan.start_at);
  const end = new Date(plan.expected_return_at);
  if (Number.isNaN(start.getTime())) return false;
  if (sameDay(start, now)) return true;
  return start.getTime() <= now.getTime() && (Number.isNaN(end.getTime()) || end.getTime() >= now.getTime() || plan.status === 'overdue_notified');
}

/**
 * Next to the Salvamont button (#1029): when the user has a trip plan for today or under way,
 * the plan can be sent as a short text. The user sends it (SMS, WhatsApp, share, copy); nothing
 * leaves the device on its own and Salvamont does not receive it automatically. No plan, no
 * section. The number of people is typed here only.
 */
export function TripPlanShare() {
  const query = useQuery({
    queryKey: tripPlansKey,
    queryFn: ({ signal }) => listTripPlans(signal),
    retry: false,
  });
  if (!query.data) return null;
  const now = new Date();
  const plans = query.data.items
    .filter((plan) => isCurrentPlan(plan, now))
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
  if (plans.length === 0) return null;
  return (
    <>
      {plans.map((plan) => (
        <PlanCard key={plan.id} plan={plan} />
      ))}
    </>
  );
}

function PlanCard({ plan }: { plan: TripPlan }) {
  const t = useTranslations('emergency.tripPlan');
  const format = useFormatter();
  const locale = useLocale();
  const [people, setPeople] = useState('');
  const [message, setMessage] = useState('');

  const unknown = t('unknown');
  const when = (iso: string) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return unknown;
    return format.dateTime(date, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  };
  const count = Number.parseInt(people, 10);
  const prefix = locale === 'ro' ? '' : `/${locale}`;
  const link =
    typeof window === 'undefined' ? '' : `${window.location.origin}${prefix}/safety/trip-plans`;

  const text = t('text', {
    trail: plan.title?.trim() || unknown,
    start: when(plan.start_at),
    back: when(plan.expected_return_at),
    people: Number.isFinite(count) && count > 0 ? String(count) : unknown,
    link,
  });

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(t('copied'));
    } catch {
      setMessage(t('copyFailed'));
    }
  }

  async function share() {
    if (typeof navigator.share !== 'function') return copy();
    try {
      await navigator.share({ text });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) await copy();
    }
  }

  const button =
    'inline-flex min-h-11 items-center rounded-control border-2 border-border px-4 font-semibold';
  return (
    <section
      aria-label={t('title')}
      className="flex flex-col gap-3 rounded-md border-2 border-border p-4"
    >
      <h2 className="text-xl font-semibold">{t('title')}</h2>
      <p className="text-sm">{t('intro')}</p>
      <Input
        label={t('peopleInput')}
        hint={t('peopleHint')}
        type="number"
        inputMode="numeric"
        min={1}
        max={99}
        value={people}
        onChange={(e) => {
          setPeople(e.target.value);
          setMessage('');
        }}
      />
      <div>
        <p className="text-sm font-medium uppercase tracking-wide">{t('preview')}</p>
        <p className="whitespace-pre-line break-words text-lg" data-testid="trip-plan-text">
          {text}
        </p>
      </div>
      <p className="text-sm">{t('sendHint')}</p>
      <div className="flex flex-wrap gap-3">
        <a href={smsLink(text)} className={button}>
          {t('sms')}
        </a>
        <a href={whatsappLink(text)} target="_blank" rel="noreferrer" className={button}>
          {t('whatsapp')}
        </a>
        <Button variant="secondary" onClick={() => void copy()}>
          {t('copy')}
        </Button>
        <Button variant="secondary" onClick={() => void share()}>
          {t('share')}
        </Button>
      </div>
      <p role="status" className="text-sm">
        {message}
      </p>
      <p className="text-sm">{t('disclaimer')}</p>
    </section>
  );
}
