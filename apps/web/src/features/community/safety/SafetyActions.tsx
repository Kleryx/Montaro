'use client';

import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { type MuteScope, setBlocked, setMuted } from './client';
import { Button, Icon } from '../ui';

/** Block or unblock a person. The other person is never told. */
export function BlockButton({ userId, initialBlocked = false }: { userId: string; initialBlocked?: boolean }) {
  const t = useTranslations('community-safety');
  const [blocked, setState] = useState(initialBlocked);
  const change = useMutation({
    mutationFn: (next: boolean) => setBlocked(userId, next),
    onSuccess: (result) => setState(result.blocked),
  });
  return (
    <div>
      <Button
        type="button"
        variant="secondary"
        icon={<Icon name={blocked ? 'unlock' : 'block'} />}
        className="aria-pressed:bg-surface-muted"
        aria-pressed={blocked}
        disabled={change.isPending}
        onClick={() => change.mutate(!blocked)}
      >
        {blocked ? t('block.unblock') : t('block.block')}
      </Button>
      {change.isError ? (
        <p role="alert" className="mt-1 font-semibold text-critical-text">
          {t('block.failed')}
        </p>
      ) : null}
    </div>
  );
}

/** Turn notifications off or on for one post, one person or one club. */
export function MuteButton({
  scope,
  targetId,
  initialMuted = false,
}: {
  scope: MuteScope;
  targetId: string;
  initialMuted?: boolean;
}) {
  const t = useTranslations('community-safety');
  const [muted, setState] = useState(initialMuted);
  const change = useMutation({
    mutationFn: (next: boolean) => setMuted(scope, targetId, next),
    onSuccess: (result) => setState(result.muted),
  });
  return (
    <div>
      <Button
        type="button"
        variant="ghost"
        icon={<Icon name={muted ? 'bell' : 'bellOff'} />}
        className="aria-pressed:bg-surface-muted"
        aria-pressed={muted}
        disabled={change.isPending}
        onClick={() => change.mutate(!muted)}
      >
        {muted ? t(`mute.${scope}.unmute`) : t(`mute.${scope}.mute`)}
      </Button>
      {change.isError ? (
        <p role="alert" className="mt-1 font-semibold text-critical-text">
          {t('mute.failed')}
        </p>
      ) : null}
    </div>
  );
}
