'use client';

import { useFormatter, useTranslations } from 'next-intl';

import type { TrailDetail } from './api';
import { formatLength } from './format';

/** Notes about the data, in a plain box (#604): gaps in OpenStreetMap, unknown direction, generated stages. */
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
        <p
          key={note.id}
          role="note"
          className="rounded-control border border-border-strong bg-surface p-3 text-sm"
        >
          {note.text}
        </p>
      ))}
    </div>
  );
}
