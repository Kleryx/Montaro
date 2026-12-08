'use client';

import { Button, Callout, EmptyState, Input, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { AdminSection } from '@/features/admin-shell/AdminSection';
import { CAMPING, DOGS, DRONES, FEE, FIRES, type Rules } from '@/features/trail-area-rules/api';
import { ApiError } from '@/lib/api';

import { areasKey, fetchRules, listEditableAreas, rulesKey, saveRules } from './api';

const KNOWN_ERRORS = new Set([
  'source_required',
  'verified_at_required',
  'invalid_verified_at',
  'forbidden',
  'not_found',
  'unauthorized',
  'network_error',
]);

function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (KNOWN_ERRORS.has(error.code)) return error.code;
    if (error.status === 403) return 'forbidden';
    if (error.status === 401) return 'unauthorized';
  }
  return 'generic';
}

/** `/admin/areas/rules`: editors, admins and park admins fill in the rules of a protected area. */
export function AreaRulesAdmin() {
  const t = useTranslations('area-rules');
  const [areaId, setAreaId] = useState('');
  const areas = useQuery({
    queryKey: areasKey,
    queryFn: ({ signal }) => listEditableAreas(signal),
  });

  return (
    <AdminSection path="areas/rules">
      <h1 className="text-2xl font-semibold">{t('admin.title')}</h1>
      <p className="mt-2 text-text-muted">{t('admin.intro')}</p>
      <div className="mt-4 space-y-4">
        {areas.isPending ? <Skeleton className="h-16" label={t('admin.loading')} /> : null}
        {areas.isError ? (
          <Callout variant="critical" title={t('admin.loadFailed')}>
            <Button type="button" variant="secondary" onClick={() => void areas.refetch()}>
              {t('retry')}
            </Button>
          </Callout>
        ) : null}
        {areas.data && areas.data.items.length === 0 ? (
          <EmptyState title={t('admin.empty')} headingLevel={2} />
        ) : null}
        {areas.data && areas.data.items.length > 0 ? (
          <>
            <Field label={t('admin.area')}>
              <select
                value={areaId}
                onChange={(event) => setAreaId(event.target.value)}
                className={SELECT}
              >
                <option value="">{t('admin.choose')}</option>
                {areas.data.items.map((area) => (
                  <option key={area.id} value={area.id}>
                    {t(area.has_rules ? 'admin.hasRules' : 'admin.noRules', { name: area.name })}
                  </option>
                ))}
              </select>
            </Field>
            {areaId ? <RulesLoader key={areaId} areaId={areaId} /> : null}
          </>
        ) : null}
      </div>
    </AdminSection>
  );
}

const SELECT =
  'h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-base text-text';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 font-medium">
      {label}
      {children}
    </label>
  );
}

function RulesLoader({ areaId }: { areaId: string }) {
  const t = useTranslations('area-rules');
  const query = useQuery({
    queryKey: rulesKey(areaId),
    queryFn: ({ signal }) => fetchRules(areaId, signal),
  });
  if (query.isPending) return <Skeleton className="h-48" label={t('admin.loading')} />;
  if (query.isError) {
    return (
      <Callout variant="critical" title={t(`admin.errors.${errorKey(query.error)}`)}>
        <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </Callout>
    );
  }
  return <RulesForm areaId={areaId} initial={query.data.rules} />;
}

function RulesForm({ areaId, initial }: { areaId: string; initial: Rules }) {
  const t = useTranslations('area-rules');
  const queryClient = useQueryClient();
  const [rules, setRules] = useState<Rules>(initial);
  const [sourceUrl, setSourceUrl] = useState(initial.source_url ?? '');
  const [verifiedAt, setVerifiedAt] = useState(initial.verified_at?.slice(0, 10) ?? '');
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      saveRules(areaId, {
        ...rules,
        fee_note: blankToNull(rules.fee_note),
        other_ro: blankToNull(rules.other_ro),
        other_en: blankToNull(rules.other_en),
        source_url: sourceUrl.trim(),
        verified_at: `${verifiedAt}T00:00:00Z`,
      }),
    onSuccess: () => {
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: areasKey });
      void queryClient.invalidateQueries({ queryKey: rulesKey(areaId) });
    },
    onError: (error) => {
      const key = errorKey(error);
      const message = t(`admin.errors.${key}`);
      setSourceError(key === 'source_required' ? message : null);
      setDateError(
        key === 'verified_at_required' || key === 'invalid_verified_at' ? message : null,
      );
      setFormError(isFieldError(key) ? null : message);
    },
  });

  const set = <K extends keyof Rules>(key: K, value: Rules[K]) => {
    setSaved(false);
    setRules((current) => ({ ...current, [key]: value }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSaved(false);
    const badSource = !/^https:\/\/[^\s/]+/i.test(sourceUrl.trim());
    const badDate = verifiedAt === '';
    setSourceError(badSource ? t('admin.errors.source_required') : null);
    setDateError(badDate ? t('admin.errors.verified_at_required') : null);
    setFormError(null);
    if (badSource || badDate) return;
    mutation.mutate();
  };

  const selects = [
    ['dogs', DOGS],
    ['camping', CAMPING],
    ['fires', FIRES],
    ['drones', DRONES],
    ['fee', FEE],
  ] as const;

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {selects.map(([rule, values]) => (
        <Field key={rule} label={t(`rules.${rule}`)}>
          <select
            value={rules[rule]}
            onChange={(event) => set(rule, event.target.value as never)}
            className={SELECT}
          >
            {values.map((value) => (
              <option key={value} value={value}>
                {t(`values.${rule}.${value}`)}
              </option>
            ))}
          </select>
        </Field>
      ))}
      <Input
        label={t('admin.feeNote')}
        value={rules.fee_note ?? ''}
        maxLength={1000}
        onChange={(event) => set('fee_note', event.target.value)}
      />
      <Input
        label={t('admin.otherRo')}
        value={rules.other_ro ?? ''}
        maxLength={1000}
        onChange={(event) => set('other_ro', event.target.value)}
      />
      <Input
        label={t('admin.otherEn')}
        value={rules.other_en ?? ''}
        maxLength={1000}
        onChange={(event) => set('other_en', event.target.value)}
      />
      <Input
        label={t('admin.sourceUrl')}
        hint={t('admin.sourceHint')}
        type="url"
        inputMode="url"
        value={sourceUrl}
        error={sourceError ?? undefined}
        onChange={(event) => setSourceUrl(event.target.value)}
      />
      <Input
        label={t('admin.verifiedAt')}
        type="date"
        value={verifiedAt}
        error={dateError ?? undefined}
        onChange={(event) => setVerifiedAt(event.target.value)}
      />
      <div aria-live="polite" className="space-y-2">
        {sourceError || dateError ? <p role="alert">{t('admin.fixErrors')}</p> : null}
        {formError ? (
          <p role="alert" className="font-semibold text-critical-text">
            {formError}
          </p>
        ) : null}
        {saved ? <p className="font-semibold">{t('admin.saved')}</p> : null}
      </div>
      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? t('admin.saving') : t('admin.save')}
      </Button>
    </form>
  );
}

function blankToNull(value: string | null): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

function isFieldError(key: string): boolean {
  return (
    key === 'source_required' || key === 'verified_at_required' || key === 'invalid_verified_at'
  );
}
