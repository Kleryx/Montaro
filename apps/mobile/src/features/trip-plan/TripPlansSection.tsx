import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useFormatter, useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { Button, Notice, useMe } from '../auth';
import { PlanActions } from './PlanActions';
import { displayPlan, usePlans } from './usePlans';

/** Profile section: my open trip plans, with "I arrived" and "Extend". Plans are created on the web. */
export function TripPlansSection(): ReactNode {
  const t = useTranslations('mobile-trip-plan');
  const format = useFormatter();
  const { palette } = usePreferences();
  const me = useMe();
  const signedIn = Boolean(me.data);
  const { query, plans } = usePlans(signedIn);
  if (!signedIn) return null;

  let content: ReactNode;
  if (query.isPending) {
    content = <Text style={{ color: palette['text-muted'] }}>{t('list.loading')}</Text>;
  } else if (query.isError && !query.data) {
    content = (
      <View style={styles.group}>
        <Notice tone="error">{t('list.loadFailed')}</Notice>
        <Button variant="secondary" label={t('list.retry')} onPress={() => void query.refetch()} />
      </View>
    );
  } else if (plans.length === 0) {
    content = <Text style={{ color: palette['text-muted'] }}>{t('list.empty')}</Text>;
  } else {
    content = plans.map((raw) => {
      const plan = displayPlan(raw);
      const back = format.dateTime(new Date(plan.expected_return_at), {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      return (
        <View
          key={plan.id}
          style={[styles.card, { borderColor: palette['border-strong'], backgroundColor: palette.surface }]}
        >
          <Text style={[styles.name, { color: palette.text }]}>{plan.name ?? t('list.unnamed')}</Text>
          <Text style={{ color: palette.text }}>{t('list.expectedReturn', { time: back })}</Text>
          <Text style={{ color: palette['text-muted'] }}>
            {t('list.contact', { name: plan.contact?.name ?? t('list.unknown') })}
          </Text>
          <Text style={{ color: palette['text-muted'] }}>{t(`status.${plan.status}`)}</Text>
          <PlanActions plan={plan} />
        </View>
      );
    });
  }

  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>
        {t('section.title')}
      </Text>
      <Text style={{ color: palette['text-muted'] }}>{t('section.hint')}</Text>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  heading: { fontSize: 18, fontWeight: '600' },
  card: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 6 },
  name: { fontSize: 16, fontWeight: '600' },
});
