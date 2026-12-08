import type { TrailDetail } from '@/features/trail-page/api';

import { QaList } from './QaList';

/** Slot of the trail page: questions and answers about the trail, with badges for verified roles. */
export function QaSection({ trail }: { trail: TrailDetail }) {
  return <QaList slug={trail.slug} />;
}
