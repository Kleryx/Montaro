'use client';

import { Callout } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';

import type { TrailDetail } from './api';
import { formatLength } from './format';

/** Notes about the data: gaps in OpenStreetMap, unknown direction, generated stages. */
export function TrailNotes({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const format = useFormatter();
  const notes: { id: string; text: string }[] = [];

  if (trail.gaps.count > 0) {
    notes.push({
      id: 'gaps',
      text: t('notes.gaps', {
        count: trail.gaps.count,
        length: formatLength(trail.gaps.length_m, (value, options) =>
          format.number(value, options),
        ),
      }),
    });
  }
  if (trail.direction_confidence === 'unknown') {
    notes.push({ id: 'direction', text: t('notes.directionUnknown') });
  }
  if (trail.tags.generated_stage === true) {
    notes.push({ id: 'generated', text: t('notes.generatedStage') });
  }
  if (notes.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      {notes.map((note) => (
        <Callout key={note.id} variant="info" title={note.text} />
      ))}
    </div>
  );
}
