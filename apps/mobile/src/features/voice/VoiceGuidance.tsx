import type { ReactNode } from 'react';

export interface VoiceGuidanceProps {
  remainingM: number | null;
  alongM: number | null;
}

/** Slot: spoken guidance. Rendered while navigating; a later issue fills it. */
export function VoiceGuidance(props: VoiceGuidanceProps): ReactNode {
  void props;
  return null;
}
