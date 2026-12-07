'use client';

import { useMemo } from 'react';

import { encodeQr, qrPath } from './qr';

const QUIET_ZONE = 4;

/**
 * The QR code of `value`, drawn as SVG in the browser. Always dark on white, whatever the theme,
 * because scanners need the contrast. `fallback` is shown when the text is too long for the code.
 */
export function QrCode({
  value,
  label,
  fallback,
}: {
  value: string;
  label: string;
  fallback: string;
}) {
  const grid = useMemo(() => encodeQr(value), [value]);
  if (!grid) return <p>{fallback}</p>;
  const size = grid.length + QUIET_ZONE * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="size-56 max-w-full self-start rounded-md border border-border"
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path transform={`translate(${QUIET_ZONE} ${QUIET_ZONE})`} d={qrPath(grid)} fill="#000000" />
    </svg>
  );
}
