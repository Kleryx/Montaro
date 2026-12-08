import type { TrailDetail } from '@/features/trail-page/api';

/** Slot: implemented by its own issue; renders nothing until then. */
export function AddToCollectionButton({ trail }: { trail: TrailDetail }) {
  void trail;
  return null;
}
