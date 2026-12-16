'use client';

import { Button, Input, Select } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { type County, CountyPicker } from '../CountyPicker';
import { RulesGate } from '../safety/RulesGate';
import {
  type Club,
  CLUB_TYPES,
  type ClubType,
  createClub,
  INTERESTS,
  type Interest,
  MAX_DESCRIPTION,
  MAX_NAME,
  MAX_RULES,
} from './api';
import { ClubError, TEXTAREA_CLASS } from './shared';

/** The form that creates a club. The person who creates it is its admin. */
export function ClubForm({ onCreated }: { onCreated: (club: Club) => void }) {
  const t = useTranslations('community-clubs');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [rules, setRules] = useState('');
  const [type, setType] = useState<ClubType>('region');
  const [interest, setInterest] = useState<Interest>('hiking');
  const [county, setCounty] = useState<County | null>(null);
  const descId = useId();
  const rulesId = useId();

  const create = useMutation({
    mutationFn: () =>
      createClub({
        name: name.trim(),
        description: description.trim(),
        club_type: type,
        interest: type === 'activity' ? interest : null,
        county_id: type === 'region' ? (county?.id ?? null) : null,
        rules: rules.trim(),
      }),
    onSuccess: onCreated,
  });

  const ready = name.trim().length >= 2 && (type !== 'region' || county !== null);

  return (
    <RulesGate>
      {(request) => (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (ready && !create.isPending) request(() => create.mutate());
          }}
        >
          <Input
            label={t('form.name')}
            value={name}
            maxLength={MAX_NAME}
            required
            onChange={(event) => setName(event.target.value)}
          />
          <Select
            label={t('form.type')}
            value={type}
            onValueChange={(value) => setType(value as ClubType)}
            options={CLUB_TYPES.map((value) => ({ value, label: t(`types.${value}`) }))}
            hint={t(`form.typeHint.${type}`)}
          />
          {type === 'region' ? <CountyPicker county={county} onChange={setCounty} /> : null}
          {type === 'activity' ? (
            <Select
              label={t('form.interest')}
              value={interest}
              onValueChange={(value) => setInterest(value as Interest)}
              options={INTERESTS.map((value) => ({ value, label: t(`interests.${value}`) }))}
            />
          ) : null}
          <div className="flex flex-col gap-1">
            <label htmlFor={descId} className="text-sm font-medium">
              {t('form.description')}
            </label>
            <textarea
              id={descId}
              rows={3}
              maxLength={MAX_DESCRIPTION}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={TEXTAREA_CLASS}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={rulesId} className="text-sm font-medium">
              {t('form.rules')}
            </label>
            <textarea
              id={rulesId}
              rows={4}
              maxLength={MAX_RULES}
              value={rules}
              onChange={(event) => setRules(event.target.value)}
              className={TEXTAREA_CLASS}
            />
            <p className="text-sm text-text-muted">{t('form.rulesHint')}</p>
          </div>
          {create.isError ? <ClubError error={create.error} title={t('form.failed')} /> : null}
          <Button type="submit" disabled={!ready || create.isPending} className="self-end">
            {create.isPending ? t('form.creating') : t('form.create')}
          </Button>
        </form>
      )}
    </RulesGate>
  );
}
