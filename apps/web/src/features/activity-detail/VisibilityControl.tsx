'use client';

import { Button, Callout, Dialog } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { type Visibility, VISIBILITIES } from '@/features/activities/api';

interface Props {
  value: Visibility;
  pending: boolean;
  failed: boolean;
  onChange: (value: Visibility) => void;
}

/** Private, by link or public; "Public" asks for a confirmation first. */
export function VisibilityControl({ value, pending, failed, onChange }: Props) {
  const t = useTranslations('activities');
  const name = useId();
  const [confirming, setConfirming] = useState(false);

  const choose = (next: Visibility) => {
    if (next === value) return;
    if (next === 'public') setConfirming(true);
    else onChange(next);
  };

  return (
    <section aria-labelledby={`${name}-title`} className="flex flex-col gap-3">
      <h2 id={`${name}-title`} className="text-xl font-semibold">
        {t('visibility.title')}
      </h2>
      <fieldset className="flex flex-col gap-2" disabled={pending}>
        <legend className="sr-only">{t('visibility.title')}</legend>
        {VISIBILITIES.map((option) => (
          <div
            key={option}
            className="flex min-h-11 items-start gap-3 rounded-md border border-border p-3"
          >
            <input
              id={`${name}-${option}`}
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => choose(option)}
              aria-describedby={`${name}-${option}-explain`}
              className="mt-2.5 size-6 shrink-0"
            />
            <div className="flex flex-col">
              <label
                htmlFor={`${name}-${option}`}
                className="flex min-h-11 cursor-pointer items-center font-medium"
              >
                {t(`visibility.${option}.label`)}
              </label>
              <span id={`${name}-${option}-explain`} className="text-sm text-text-muted">
                {t(`visibility.${option}.explain`)}
              </span>
            </div>
          </div>
        ))}
      </fieldset>
      {pending ? (
        <p role="status" className="text-sm text-text-muted">
          {t('visibility.saving')}
        </p>
      ) : null}
      {failed ? <Callout variant="critical" title={t('visibility.failed')} /> : null}
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('visibility.confirm.title')}
        description={t('visibility.confirm.description')}
        closeLabel={t('visibility.confirm.close')}
      >
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            {t('visibility.confirm.cancel')}
          </Button>
          <Button
            onClick={() => {
              setConfirming(false);
              onChange('public');
            }}
          >
            {t('visibility.confirm.accept')}
          </Button>
        </div>
      </Dialog>
    </section>
  );
}
