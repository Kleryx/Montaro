'use client';

import { Callout } from '@montaro/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { useAccountMe } from './AccountGate';
import { AVATAR_IDS, type AvatarId, avatarNameKey, avatarSrc, isAvatarId } from './avatars';
import { accountMeKey, headerMeKey, setAvatar } from './client';
import { accountErrorKey } from './errors';

/** `/account`: the 15 drawings in a grid; a click chooses and saves, a second click removes. */
export function AvatarPicker() {
  const t = useTranslations('account');
  const queryClient = useQueryClient();
  const me = useAccountMe();
  const chosen = isAvatarId(me.data?.avatar) ? me.data.avatar : null;
  const [pending, setPending] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);

  if (!me.data) return null;

  async function choose(next: AvatarId | null) {
    setAlert(null);
    setPending(true);
    try {
      const updated = await setAvatar(next);
      queryClient.setQueryData(accountMeKey, updated);
      queryClient.setQueryData(headerMeKey, updated);
    } catch (failure) {
      setAlert(t(`errors.${accountErrorKey(failure)}`));
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="avatar-title" className="flex max-w-md flex-col gap-3">
      <h2 id="avatar-title" className="text-lg font-semibold">
        {t('avatar.title')}
      </h2>
      <p className="text-sm text-text-muted">{t('avatar.hint')}</p>
      {alert ? <Callout variant="critical" title={alert} /> : null}
      <ul className="grid grid-cols-5 gap-3">
        {AVATAR_IDS.map((id) => {
          const name = t(`avatar.names.${avatarNameKey(id)}`);
          const selected = id === chosen;
          return (
            <li key={id}>
              <button
                type="button"
                aria-pressed={selected}
                aria-label={name}
                title={name}
                disabled={pending}
                onClick={() => void choose(id)}
                className={`block rounded-full p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-current ${
                  selected ? 'ring-4 ring-current' : 'hover:ring-2 hover:ring-current'
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={avatarSrc(id)} alt="" width={100} height={100} className="size-full rounded-full" />
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        disabled={pending || chosen === null}
        onClick={() => void choose(null)}
        className="self-start text-sm underline disabled:no-underline disabled:opacity-50"
      >
        {t('avatar.remove')}
      </button>
    </section>
  );
}
