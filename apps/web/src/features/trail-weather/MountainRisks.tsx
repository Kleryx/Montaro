'use client';

import { Callout } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';

import type { TrailWeather } from './api';
import { type MountainRisk, mountainRisks } from './risks';
import { formatHourMinute } from './time';

const VARIANT = { critical: 'critical', warning: 'warning', info: 'info' } as const;

/**
 * Frost, storms, gusts, cold and snow from the forecast, only when a threshold is reached.
 * Nothing is shown when no message is triggered: that is not a promise of good conditions.
 */
export function MountainRisks({
  weather,
  maxEleM,
}: {
  weather: TrailWeather;
  maxEleM: number | null;
}) {
  const t = useTranslations('trail-weather');
  const format = useFormatter();
  const risks = mountainRisks(weather, maxEleM);
  if (risks.length === 0) return null;

  const number = (value: number) => format.number(Math.round(value));
  const text = (risk: MountainRisk): string => {
    switch (risk.kind) {
      case 'freezing':
        return t('risks.freezing', {
          level: number(risk.freezingLevelM),
          max: number(risk.maxEleM),
        });
      case 'storm':
        return t('risks.storm', {
          from: formatHourMinute(risk.from) ?? t('unknown'),
          to: formatHourMinute(risk.to) ?? t('unknown'),
        });
      case 'gusts':
        return t('risks.gusts', { value: number(risk.gustsKmh) });
      case 'cold':
        return t('risks.cold', { value: number(risk.apparentC) });
      case 'snow':
        return t('risks.snow', { value: number(risk.depthCm) });
    }
  };

  return (
    <section aria-labelledby="mountain-risks-title" className="flex flex-col gap-2">
      <h3 id="mountain-risks-title" className="text-lg font-semibold">
        {t('risks.title')}
      </h3>
      <ul className="flex flex-col gap-2">
        {risks.map((risk) => (
          <li key={risk.kind === 'storm' ? `storm-${risk.from}` : risk.kind}>
            {/* The title names the severity in words; the icon and colour only repeat it. */}
            <Callout variant={VARIANT[risk.severity]} title={t(`risks.severity.${risk.severity}`)}>
              <p data-risk={risk.kind}>{text(risk)}</p>
            </Callout>
          </li>
        ))}
      </ul>
      <p className="text-sm text-text-muted">{t('risks.model')}</p>
    </section>
  );
}
