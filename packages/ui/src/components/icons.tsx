import type { ReactNode } from 'react';

const base = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export function InfoIcon() {
  return (
    <svg {...base} data-icon="info">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </svg>
  );
}

export function WarningIcon() {
  return (
    <svg {...base} data-icon="warning">
      <path d="M12 3 2 20h20z" />
      <path d="M12 10v4M12 17h.01" />
    </svg>
  );
}

export function CriticalIcon() {
  return (
    <svg {...base} data-icon="critical">
      <path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z" />
      <path d="m9 9 6 6M15 9l-6 6" />
    </svg>
  );
}

export function SearchIcon() {
  return (
    <svg {...base} width={18} height={18} data-icon="search">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </svg>
  );
}

/* Action and statistic icons (design-local): one stroke style, 20 px, next to a text label. */

function icon(name: string, children: ReactNode, size = 20) {
  return (
    <svg {...base} width={size} height={size} data-icon={name}>
      {children}
    </svg>
  );
}

type IconProps = { size?: number };

export const RouteIcon = ({ size }: IconProps) =>
  icon(
    'route',
    <>
      <circle cx="6" cy="19" r="2.5" />
      <circle cx="18" cy="5" r="2.5" />
      <path d="M8.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.5" />
    </>,
    size,
  );
export const DownloadIcon = ({ size }: IconProps) =>
  icon(
    'download',
    <>
      <path d="M12 4v11M7 10l5 5 5-5" />
      <path d="M5 20h14" />
    </>,
    size,
  );
export const CubeIcon = ({ size }: IconProps) =>
  icon(
    'cube',
    <>
      <path d="M12 3 4 7.5v9L12 21l8-4.5v-9z" />
      <path d="M4 7.5 12 12l8-4.5M12 12v9" />
    </>,
    size,
  );
export const PrinterIcon = ({ size }: IconProps) =>
  icon(
    'printer',
    <>
      <path d="M7 9V3h10v6" />
      <rect x="3" y="9" width="18" height="8" rx="2" />
      <path d="M7 14h10v7H7z" />
    </>,
    size,
  );
export const FolderPlusIcon = ({ size }: IconProps) =>
  icon(
    'folder-plus',
    <>
      <path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M12 10v6M9 13h6" />
    </>,
    size,
  );
export const WatchIcon = ({ size }: IconProps) =>
  icon(
    'watch',
    <>
      <rect x="6" y="6" width="12" height="12" rx="3" />
      <path d="M9 6l1-3h4l1 3M9 18l1 3h4l1-3M12 10v2l1.5 1.5" />
    </>,
    size,
  );
export const CardIcon = ({ size }: IconProps) =>
  icon(
    'card',
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M7 10h6M7 14h10" />
    </>,
    size,
  );
export const FlagIcon = ({ size }: IconProps) =>
  icon(
    'flag',
    <>
      <path d="M5 21V4" />
      <path d="M5 4h11l-2 4 2 4H5" />
    </>,
    size,
  );
export const NoteIcon = ({ size }: IconProps) =>
  icon(
    'note',
    <>
      <path d="M4 4h16v12l-4 4H4z" />
      <path d="M16 20v-4h4M8 9h8M8 13h5" />
    </>,
    size,
  );
export const SignpostIcon = ({ size }: IconProps) =>
  icon(
    'signpost',
    <>
      <path d="M12 3v18M9 21h6" />
      <path d="M5 6h11l3 2.5L16 11H5z" />
    </>,
    size,
  );
export const ChevronDownIcon = ({ size }: IconProps) =>
  icon('chevron-down', <path d="M6 9l6 6 6-6" />, size ?? 16);
export const SwapIcon = ({ size }: IconProps) =>
  icon(
    'swap',
    <>
      <path d="M7 4 3 8l4 4M3 8h14" />
      <path d="m17 20 4-4-4-4M21 16H7" />
    </>,
    size,
  );
export const RulerIcon = ({ size }: IconProps) =>
  icon(
    'ruler',
    <>
      <path d="M3 16 16 3l5 5L8 21z" />
      <path d="m7 12 2 2M10 9l2 2M13 6l2 2" />
    </>,
    size,
  );
export const TrendUpIcon = ({ size }: IconProps) =>
  icon(
    'trend-up',
    <>
      <path d="M3 18 9 12l4 4 8-8" />
      <path d="M15 8h6v6" />
    </>,
    size,
  );
export const TrendDownIcon = ({ size }: IconProps) =>
  icon(
    'trend-down',
    <>
      <path d="M3 6l6 6 4-4 8 8" />
      <path d="M15 16h6v-6" />
    </>,
    size,
  );
export const ClockIcon = ({ size }: IconProps) =>
  icon(
    'clock',
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>,
    size,
  );
export const MountainIcon = ({ size }: IconProps) =>
  icon(
    'mountain',
    <>
      <path d="M2 20 9 7l4 7 2.5-4L22 20z" />
      <path d="m7.5 10 1.5 1.5L10.5 10" />
    </>,
    size,
  );
export const HeartbeatIcon = ({ size }: IconProps) =>
  icon('heartbeat', <path d="M3 12h4l2-5 4 10 2-5h6" />, size);
