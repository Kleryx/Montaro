'use client';

import { Callout, Card, UnknownValue } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import type { Place } from './schemas';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
      <dt className="font-medium sm:w-64">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** The fixed text shown on every climbing and via ferrata page: no technical instructions. */
function Notice() {
  const t = useTranslations('map-vertical');
  return <Callout variant="warning" title={t('climbing.notice')} />;
}

/** Grades and number of routes of a climbing area, as tagged in OSM; unknown where missing. */
export function ClimbingFacts({ place }: { place: Place }) {
  const t = useTranslations('map-vertical');
  const { climbing_grade_min: min, climbing_grade_max: max, climbing_routes: routes } = place.facts;
  const unknown = <UnknownValue label={t('unknown')} />;
  let grades: ReactNode = unknown;
  if (min && max && min !== max) grades = t('climbing.gradesRange', { min, max });
  else if (min || max) grades = t('climbing.gradesSingle', { grade: (min ?? max) as string });
  return (
    <Card title={t('climbing.title')} headingLevel={2}>
      <dl className="flex flex-col gap-3">
        <Row label={t('climbing.grades')}>{grades}</Row>
        <Row label={t('climbing.routes')}>
          {routes === null || routes === undefined
            ? unknown
            : t('climbing.routesValue', { count: routes })}
        </Row>
      </dl>
      <Notice />
    </Card>
  );
}

/** The OSM `via_ferrata_scale` (0 to 6) of a via ferrata; unknown when the tag is missing. */
export function ViaFerrataFacts({ scale }: { scale: number | null }) {
  const t = useTranslations('map-vertical');
  return (
    <Card title={t('climbing.title')} headingLevel={2}>
      <dl className="flex flex-col gap-3">
        <Row label={t('climbing.scale')}>
          {scale === null ? (
            <UnknownValue label={t('unknown')} />
          ) : (
            t('climbing.scaleValue', { scale })
          )}
        </Row>
      </dl>
      <Notice />
    </Card>
  );
}
