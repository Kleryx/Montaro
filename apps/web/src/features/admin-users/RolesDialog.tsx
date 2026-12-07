'use client';

import { Button, Callout, Checkbox, Dialog } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { ApiError } from '@/lib/api';

import { putRoles } from './client';
import { ScopePicker, type ScopeChoice } from './ScopePicker';
import { type AdminUser, ROLE_NAMES, type RoleGrant, type RoleName } from './schemas';

type ScopedRole = 'park_admin' | 'hut_keeper';
const SCOPED: Record<ScopedRole, 'area' | 'poi'> = { park_admin: 'area', hut_keeper: 'poi' };
const GLOBAL_ROLES = ROLE_NAMES.filter((role) => !(role in SCOPED));

interface Draft {
  global: Record<string, boolean>;
  scoped: Record<ScopedRole, { on: boolean; items: ScopeChoice[] }>;
}

function draftOf(user: AdminUser): Draft {
  const has = (role: RoleName) => user.roles.some((entry) => entry.role === role);
  const items = (role: ScopedRole): ScopeChoice[] =>
    user.roles.flatMap((entry) => (entry.role === role && entry.scope ? [entry.scope] : []));
  return {
    global: Object.fromEntries(GLOBAL_ROLES.map((role) => [role, has(role)])),
    scoped: {
      park_admin: { on: has('park_admin'), items: items('park_admin') },
      hut_keeper: { on: has('hut_keeper'), items: items('hut_keeper') },
    },
  };
}

export function grantsOf(draft: Draft): RoleGrant[] {
  const grants: RoleGrant[] = GLOBAL_ROLES.filter((role) => draft.global[role]).map((role) => ({
    role,
    scope: null,
  }));
  for (const role of Object.keys(SCOPED) as ScopedRole[]) {
    const entry = draft.scoped[role];
    if (entry.on) {
      for (const item of entry.items) grants.push({ role, scope: { type: item.type, id: item.id } });
    }
  }
  return grants;
}

const KNOWN_ERRORS = ['invalid_scope', 'cannot_remove_own_admin', 'forbidden'] as const;

export function RolesDialog({
  user,
  open,
  onOpenChange,
}: {
  user: AdminUser;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('admin');
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => draftOf(user));
  const mutation = useMutation({
    mutationFn: () => putRoles(user.id, grantsOf(draft)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      onOpenChange(false);
    },
  });

  const missingScope = (Object.keys(SCOPED) as ScopedRole[]).some(
    (role) => draft.scoped[role].on && draft.scoped[role].items.length === 0,
  );
  const error = mutation.error;
  const known = error instanceof ApiError ? KNOWN_ERRORS.find((code) => code === error.code) : null;

  const setScoped = (role: ScopedRole, patch: Partial<Draft['scoped'][ScopedRole]>) =>
    setDraft((current) => ({
      ...current,
      scoped: { ...current.scoped, [role]: { ...current.scoped[role], ...patch } },
    }));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(draftOf(user));
        mutation.reset();
        onOpenChange(next);
      }}
      title={t('users.editTitle', { name: user.display_name })}
      description={user.email}
      closeLabel={t('users.close')}
    >
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        <fieldset className="space-y-1">
          <legend className="sr-only">{t('users.rolesLegend')}</legend>
          {GLOBAL_ROLES.map((role) => (
            <Checkbox
              key={role}
              label={t(`users.roles.${role}`)}
              checked={draft.global[role] === true}
              onCheckedChange={(checked) =>
                setDraft((current) => ({
                  ...current,
                  global: { ...current.global, [role]: checked === true },
                }))
              }
            />
          ))}
          {(Object.keys(SCOPED) as ScopedRole[]).map((role) => (
            <div key={role}>
              <Checkbox
                label={t(`users.roles.${role}`)}
                checked={draft.scoped[role].on}
                onCheckedChange={(checked) => setScoped(role, { on: checked === true })}
              />
              {draft.scoped[role].on ? (
                <ScopePicker
                  type={SCOPED[role]}
                  chosen={draft.scoped[role].items}
                  onChange={(items) => setScoped(role, { items })}
                />
              ) : null}
            </div>
          ))}
        </fieldset>
        {missingScope ? (
          <p className="text-sm text-text-muted">{t('users.scopeRequired')}</p>
        ) : null}
        {error ? (
          <Callout variant="critical" title={t('users.saveFailed')}>
            {known ? t(`users.errors.${known}`) : t('users.errors.generic')}
          </Callout>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            {t('users.cancel')}
          </Button>
          <Button type="submit" disabled={mutation.isPending || missingScope}>
            {mutation.isPending ? t('users.saving') : t('users.save')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
