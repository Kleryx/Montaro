'use client';

import type { TrailDetail } from '@/features/trail-page/api';

import { SendToGarmin } from './SendToGarmin';

/** The trail page slot: "Send to Garmin", visible only with Garmin connected and active. */
export function SendToDeviceButton({
  trail,
  iconOnly = false,
}: {
  trail: TrailDetail;
  iconOnly?: boolean;
}) {
  return (
    <SendToGarmin source={{ trail_slug: trail.slug }} name={trail.name} iconOnly={iconOnly} />
  );
}
