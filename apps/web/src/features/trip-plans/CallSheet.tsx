'use client';

import { Button, Input } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { Link } from '@/i18n/navigation';

import type { TripPlan } from './schemas';

type CopyState = 'idle' | 'copied' | 'failed';

/**
 * Trip details in large type, to read out or show on the phone during a call (#1009).
 * Everything comes from the plan the user entered; what is missing reads "unknown".
 * The number of people is typed here only: it is not saved and not sent anywhere.
 */
export function CallSheet({ plan }: { plan: TripPlan }) {
  const t = useTranslations('trip-plans');
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState('');
  const [copy, setCopy] = useState<CopyState>('idle');
  const panelId = useId();

  const unknown = t('callSheet.unknown');
  const when = (iso: string | null | undefined) => {
    if (!iso) return unknown;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return unknown;
    return format.dateTime(date, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };
  const count = Number.parseInt(people, 10);

  const rows: [string, string][] = [
    [t('callSheet.trail'), plan.title?.trim() || unknown],
    [t('callSheet.start'), when(plan.start_at)],
    [t('callSheet.return'), when(plan.expected_return_at)],
    [t('callSheet.people'), Number.isFinite(count) && count > 0 ? String(count) : unknown],
    [t('callSheet.notes'), plan.notes?.trim() || unknown],
  ];

  const copyText = async () => {
    const text = [t('callSheet.title'), ...rows.map(([label, value]) => `${label}: ${value}`)].join(
      '\n',
    );
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Button
          variant="secondary"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            setOpen((value) => !value);
            setCopy('idle');
          }}
        >
          {open ? t('callSheet.close') : t('callSheet.open')}
        </Button>
      </div>
      {open ? (
        <section
          id={panelId}
          aria-label={t('callSheet.title')}
          className="flex flex-col gap-4 rounded-md border-2 border-border bg-surface p-4"
        >
          <p className="text-sm">{t('callSheet.hint')}</p>
          <dl className="flex flex-col gap-3">
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm font-medium uppercase tracking-wide">{label}</dt>
                <dd className="text-2xl font-semibold leading-snug break-words">{value}</dd>
              </div>
            ))}
          </dl>
          <Input
            label={t('callSheet.peopleInput')}
            hint={t('callSheet.peopleHint')}
            type="number"
            inputMode="numeric"
            min={1}
            max={99}
            value={people}
            onChange={(e) => {
              setPeople(e.target.value);
              setCopy('idle');
            }}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={copyText}>{t('callSheet.copy')}</Button>
            <Link href="/safety" className="underline">
              {t('callSheet.emergencyLink')}
            </Link>
          </div>
          {copy === 'copied' ? <p role="status">{t('callSheet.copied')}</p> : null}
          {copy === 'failed' ? (
            <p role="alert" className="font-medium text-critical-text">
              {t('callSheet.copyFailed')}
            </p>
          ) : null}
          <p className="text-sm">{t('callSheet.disclaimer')}</p>
        </section>
      ) : null}
    </div>
  );
}
