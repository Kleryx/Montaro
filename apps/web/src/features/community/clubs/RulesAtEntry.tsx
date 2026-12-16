'use client';

import { Button, Checkbox } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { RulesGate } from '../safety/RulesGate';
import { ClubError } from './shared';
import type { Club } from './api';

/**
 * What a person sees before entering a club: its description and rules, a box to accept them (when
 * the club has rules) and the button. The community rules (#1341) come first, through `RulesGate`.
 */
export function RulesAtEntry({
  club,
  pending,
  error,
  onJoin,
}: {
  club: Club;
  pending: boolean;
  error: unknown;
  onJoin: (acceptRules: boolean) => void;
}) {
  const t = useTranslations('community-clubs');
  const [accepted, setAccepted] = useState(false);
  const [missing, setMissing] = useState(false);
  const hasRules = club.rules.trim().length > 0;
  return (
    <section aria-labelledby="entry-title" className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <h2 id="entry-title" className="text-lg font-semibold">
        {hasRules ? t('entry.rulesTitle') : t('entry.title')}
      </h2>
      {hasRules ? (
        <>
          <p className="whitespace-pre-line rounded-control bg-surface-muted p-3">{club.rules}</p>
          <Checkbox
            label={t('entry.accept')}
            checked={accepted}
            onCheckedChange={(value) => {
              setAccepted(value === true);
              setMissing(false);
            }}
          />
          {missing ? (
            <p role="alert" className="font-semibold text-critical-text">
              {t('entry.mustAccept')}
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-text-muted">{t('entry.noRules')}</p>
      )}
      <RulesGate>
        {(request) => (
          <Button
            type="button"
            className="self-start"
            disabled={pending}
            onClick={() => {
              if (hasRules && !accepted) {
                setMissing(true);
                return;
              }
              request(() => onJoin(accepted));
            }}
          >
            {pending ? t('entry.joining') : t('entry.join')}
          </Button>
        )}
      </RulesGate>
      {error ? <ClubError error={error} title={t('entry.failed')} /> : null}
    </section>
  );
}
