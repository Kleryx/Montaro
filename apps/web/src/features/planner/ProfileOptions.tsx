'use client';

import { SegmentedControl, Switch } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { usePlannerStore } from './store';
import { PROFILES, type Profile } from './types';

function isProfile(value: string): value is Profile {
  return (PROFILES as readonly string[]).includes(value);
}

/** The profile selector and the two routing switches. */
export function ProfileOptions() {
  const t = useTranslations('planner');
  const profile = usePlannerStore((state) => state.profile);
  const options = usePlannerStore((state) => state.options);
  const setProfile = usePlannerStore((state) => state.setProfile);
  const setOption = usePlannerStore((state) => state.setOption);

  return (
    <div className="space-y-2">
      <SegmentedControl
        label={t('profile.label')}
        value={profile}
        options={PROFILES.map((value) => ({ value, label: t(`profile.${value}`) }))}
        onValueChange={(value) => {
          if (isProfile(value)) setProfile(value);
        }}
        className="flex w-full flex-wrap"
      />
      <div role="group" aria-label={t('options.label')}>
        <Switch
          label={t('options.preferMarked')}
          checked={options.prefer_marked}
          onCheckedChange={(value) => setOption('prefer_marked', value)}
        />
        <Switch
          label={t('options.avoidRoads')}
          checked={options.avoid_roads}
          onCheckedChange={(value) => setOption('avoid_roads', value)}
        />
      </div>
    </div>
  );
}
