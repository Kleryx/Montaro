'use client';

import { Button, Callout, Dialog } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { acceptRules, getRules, rulesKey } from './client';
import { RulesContent } from './RulesContent';

/**
 * Shows the rules summary before the first post and asks for acceptance and for the minimum-age
 * confirmation. `children` is rendered with `request`, which runs `onAccepted` at once when the
 * rules are already accepted and otherwise opens the dialog first.
 */
export function RulesGate({
  children,
}: {
  children: (request: (onAccepted: () => void) => void, loading: boolean) => React.ReactNode;
}) {
  const t = useTranslations('community-safety');
  const client = useQueryClient();
  const state = useQuery({ queryKey: rulesKey, queryFn: ({ signal }) => getRules(signal) });
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [age, setAge] = useState(false);
  const [missingAge, setMissingAge] = useState(false);
  const ageId = useId();

  const accept = useMutation({
    mutationFn: (version: number) => acceptRules(version),
    onSuccess: (next) => {
      client.setQueryData(rulesKey, next);
      const run = pending;
      setPending(null);
      run?.();
    },
  });

  function request(onAccepted: () => void) {
    if (state.data?.accepted) onAccepted();
    else setPending(() => onAccepted);
  }

  function submit() {
    if (!age) {
      setMissingAge(true);
      return;
    }
    if (state.data) accept.mutate(state.data.version);
  }

  return (
    <>
      {children(request, state.isPending)}
      <Dialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={t('gate.title')}
        description={t('gate.description')}
        closeLabel={t('gate.close')}
      >
        <div className="space-y-4">
          <RulesContent summary />
          <label htmlFor={ageId} className="mt-ease flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-surface-muted">
            <input
              id={ageId}
              type="checkbox"
              checked={age}
              onChange={(event) => {
                setAge(event.target.checked);
                setMissingAge(false);
              }}
              className="size-5 accent-[var(--color-brand)]"
            />
            {t('gate.age')}
          </label>
          {missingAge ? (
            <p role="alert" className="font-semibold text-critical-text">
              {t('gate.ageRequired')}
            </p>
          ) : null}
          <div role="alert">
            {accept.isError || state.isError ? (
              <Callout variant="critical" title={t('gate.failed')} />
            ) : null}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPending(null)}>
              {t('gate.cancel')}
            </Button>
            <Button type="button" disabled={accept.isPending || !state.data} onClick={submit}>
              {accept.isPending ? t('gate.working') : t('gate.accept')}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
