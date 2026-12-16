import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useFormatter, useTranslations } from 'use-intl';

import { ApiError } from '@/lib/api';
import { usePreferences } from '@/providers/preferences';

import { Button, Notice } from '../auth';
import { cancelPlan, canExtend, checkIn, extend, extendedReturn, type ActionOutcome } from './actions';
import { EXTEND_HOURS, type TripPlan } from './api';
import { TRIP_PLANS_KEY, markQueued, queuedFor } from './usePlans';

/** The buttons of one open plan: "I arrived", "Extend" (+1 h, +2 h) and cancel. */
export function PlanActions({
  plan,
  withExtend = true,
  withCancel = true,
}: {
  plan: TripPlan;
  withExtend?: boolean;
  withCancel?: boolean;
}): ReactNode {
  const t = useTranslations('mobile-trip-plan');
  const format = useFormatter();
  const { palette } = usePreferences();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = queuedFor(plan.id);

  function finish(
    outcome: ActionOutcome,
    action: 'check_in' | 'extend' | 'cancel',
    expectedReturnAt?: string,
  ): void {
    if (outcome === 'queued') {
      markQueued(plan.id, { action, expectedReturnAt });
    } else {
      void client.invalidateQueries({ queryKey: TRIP_PLANS_KEY });
    }
  }

  async function perform(
    action: 'check_in' | 'extend' | 'cancel',
    call: () => Promise<ActionOutcome>,
    expectedReturnAt?: string,
  ): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      finish(await call(), action, expectedReturnAt);
    } catch (failure) {
      // The server said no (or something broke): show it, never a made-up success.
      setError(
        failure instanceof ApiError && failure.status > 0
          ? t('errors.rejected')
          : t('errors.generic'),
      );
    } finally {
      setBusy(false);
    }
  }

  if (waiting) {
    return (
      <View style={styles.group}>
        <Notice tone="info">{t('queued.message')}</Notice>
        <Text style={{ color: palette['text-muted'] }}>{t('queued.warning')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.group}>
      <Button
        label={t('actions.arrived')}
        disabled={busy}
        onPress={() => void perform('check_in', () => checkIn(plan))}
      />
      {withExtend ? (
        <View style={styles.row} accessibilityRole="toolbar">
          <Text style={{ color: palette['text-muted'] }}>{t('actions.extend')}</Text>
          {EXTEND_HOURS.map((hours) => (
            <Button
              key={hours}
              variant="secondary"
              label={t('actions.extendBy', { count: hours })}
              hint={t('actions.extendHint', {
                time: format.dateTime(new Date(extendedReturn(plan, hours)), {
                  dateStyle: 'short',
                  timeStyle: 'short',
                }),
              })}
              disabled={busy || !canExtend(plan, hours)}
              onPress={() =>
                void perform('extend', () => extend(plan, hours), extendedReturn(plan, hours))
              }
            />
          ))}
        </View>
      ) : null}
      {withCancel ? (
        <Button
          variant="danger"
          label={t('actions.cancel')}
          disabled={busy}
          onPress={() => void perform('cancel', () => cancelPlan(plan))}
        />
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
});
