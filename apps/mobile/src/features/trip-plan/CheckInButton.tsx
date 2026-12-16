import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { useMe } from '../auth';
import { PlanActions } from './PlanActions';
import { displayPlan, usePlans } from './usePlans';

export interface CheckInButtonProps {
  /** Plan being navigated, when there is one. */
  planId: string | null;
  trailId: string | null;
}

/** "I arrived" check-in for the trip plan; shown in the summary at the end, only when an open plan matches. */
export function CheckInButton({ planId, trailId }: CheckInButtonProps): ReactNode {
  const t = useTranslations('mobile-trip-plan');
  const { palette } = usePreferences();
  const me = useMe();
  const { plans } = usePlans(Boolean(me.data));
  const match = plans.find(
    (plan) =>
      (planId !== null && plan.plan_id === planId) ||
      (planId === null && trailId !== null && plan.trail_id === trailId),
  );
  if (!match) return null;
  const plan = displayPlan(match);
  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t('checkIn.title')}
      </Text>
      <PlanActions plan={plan} withExtend={false} withCancel={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  title: { fontSize: 16, fontWeight: '600' },
});
