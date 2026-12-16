import { TOUCH_TARGET } from '@montaro/tokens';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText, StatusIcon, type StatusGlyph } from '@/components/ui/StatusIcon';
import { useTranslations } from 'use-intl';

import { openLocationSettings } from '../location';
import { Button } from '../recording/ui';
import { usePreferences } from '@/providers/preferences';

import { allClear, isChecking, needsDownload, type CheckResult, type CheckState } from './checks';
import { defaultDeps, type ReadinessDeps } from './deps';
import { useReadiness } from './useReadiness';

/** The check closes by itself after this long when everything is in order. */
export const AUTO_CLOSE_MS = 2000;

export interface ReadinessGateProps {
  trail: string | null;
  plan: string | null;
  children: ReactNode;
  /** Phone services; defaults to the real ones. */
  deps?: ReadinessDeps;
}

/** The marks drawn as icons (#1354); "?" and "…" stay as text. */
const ICON_MARKS: Partial<Record<CheckState, StatusGlyph>> = { ok: '✓', missing: '✗', warning: '⚠' };

const MARKS: Record<CheckState, string> = {
  ok: '✓',
  missing: '✗',
  warning: '!',
  unknown: '?',
  checking: '…',
};

/**
 * Shows what is missing for offline use before navigation starts. It never blocks for good:
 * "Start anyway" always lets the start button through, and it says nothing about the safety of a route.
 */
export function ReadinessGate({ trail, plan, children, deps = defaultDeps }: ReadinessGateProps): ReactNode {
  const t = useTranslations('mobile-offline-check');
  const { palette } = usePreferences();
  const readiness = useReadiness(trail, plan, deps);
  const [dismissed, setDismissed] = useState(false);
  const { results } = readiness;
  const clear = !isChecking(results) && allClear(results);

  useEffect(() => {
    if (dismissed || !clear) return;
    const timer = setTimeout(() => setDismissed(true), AUTO_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [clear, dismissed]);

  // Coming back from the system settings: read the permission again.
  const { refresh } = readiness;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  if (dismissed) return children;

  const background = results.find((result) => result.id === 'background');
  const missingDownload = needsDownload(results);
  const muted = { color: palette['text-muted'] };

  const markColor = (state: CheckState): string =>
    state === 'missing' ? palette['critical-text'] : state === 'warning' ? palette['warning-text'] : palette.text;

  const detailText = (result: CheckResult): string =>
    t(`checks.${result.id}.${result.detail}` as never, { percent: result.percent ?? 0 });

  return (
    <View
      accessibilityLabel={t('title')}
      style={[styles.card, { backgroundColor: palette.surface, borderColor: palette['border-strong'] }]}
    >
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t('title')}
      </Text>
      <Text style={[styles.body, { color: palette.text }]}>{t('tagline')}</Text>
      {results.map((result) => {
        const stateWord = t(`state.${result.state}` as never);
        const label = t(`checks.${result.id}.label` as never);
        const detail = detailText(result);
        return (
          <View
            key={result.id}
            accessible
            accessibilityLabel={`${label}: ${stateWord}. ${detail}`}
            style={styles.row}
          >
            {ICON_MARKS[result.state] ? (
              <View style={styles.markIcon}>
                <StatusIcon glyph={ICON_MARKS[result.state] as StatusGlyph} color={markColor(result.state)} size={22} />
              </View>
            ) : (
              <Text style={[styles.mark, { color: markColor(result.state) }]}>{MARKS[result.state]}</Text>
            )}
            <View style={styles.rowText}>
              <Text style={[styles.rowLabel, { color: palette.text }]}>
                {label}
                {' · '}
                {stateWord}
              </Text>
              <Text style={[styles.body, muted]}>{detail}</Text>
            </View>
          </View>
        );
      })}
      <Text style={[styles.body, muted]}>{t('scope')}</Text>
      {readiness.downloadError ? (
        <IconText glyph="✗" accessibilityRole="alert" style={[styles.body, { color: palette['critical-text'], fontWeight: '600' }]}>
          {t(`errors.${readiness.downloadError}` as never)}
        </IconText>
      ) : null}
      {clear ? (
        <Text accessibilityLiveRegion="polite" style={[styles.body, { color: palette.text }]}>
          {t('allGood')}
        </Text>
      ) : null}
      {missingDownload && readiness.isWifi === false ? (
        <Text accessibilityRole="alert" style={[styles.body, { color: palette['warning-text'], fontWeight: '600' }]}>
          {'! '}
          {t('notWifi')}
        </Text>
      ) : null}
      {missingDownload ? (
        <Button
          label={readiness.downloading ? t('actions.downloading') : t('actions.download')}
          onPress={() => void readiness.download()}
          disabled={readiness.downloading}
        />
      ) : null}
      {background?.state === 'missing' ? (
        <Button label={t('actions.openSettings')} kind="secondary" onPress={() => void openLocationSettings()} />
      ) : null}
      <Button label={t('actions.startAnyway')} kind="secondary" onPress={() => setDismissed(true)} />
    </View>
  );
}

const styles = StyleSheet.create({
  markIcon: { width: 28, alignItems: 'center', paddingTop: 2 },
  card: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 12 },
  title: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', gap: 12, minHeight: TOUCH_TARGET, alignItems: 'flex-start' },
  mark: { fontSize: 20, fontWeight: '700', width: 24, textAlign: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { fontSize: 15, fontWeight: '600' },
});
