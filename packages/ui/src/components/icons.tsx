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

/* Section and place icons of the trail page (#977): the same stroke style, always with the text. */
export const ListIcon = ({ size }: IconProps) =>
  icon('list', <path d="M4 6h16M4 12h16M4 18h10" />, size);
export const CloudIcon = ({ size }: IconProps) =>
  icon('cloud', <path d="M7 18a4 4 0 0 1 0-8 5 5 0 0 1 9.6-1.5A3.5 3.5 0 1 1 17 18z" />, size);
export const ShieldIcon = ({ size }: IconProps) =>
  icon('shield', <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />, size);
export const CarIcon = ({ size }: IconProps) =>
  icon(
    'car',
    <>
      <path d="M5 16V11l2-5h10l2 5v5zM3 16h18v3H3z" />
      <path d="M7 13h.01M17 13h.01" />
    </>,
    size,
  );
export const CameraIcon = ({ size }: IconProps) =>
  icon(
    'camera',
    <>
      <rect x="3" y="6" width="18" height="14" rx="2" />
      <circle cx="12" cy="13" r="3.5" />
      <path d="M8 6l1.5-2h5L16 6" />
    </>,
    size,
  );
export const StarIcon = ({ size }: IconProps) =>
  icon('star', <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />, size);
export const BackpackIcon = ({ size }: IconProps) =>
  icon('backpack', <path d="M8 7V5a4 4 0 0 1 8 0v2M5 7h14l-1 14H6z" />, size);
export const MoreIcon = ({ size }: IconProps) =>
  icon(
    'more',
    <>
      <circle cx="5" cy="12" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="19" cy="12" r="1.5" />
    </>,
    size,
  );
export const SunIcon = ({ size }: IconProps) =>
  icon(
    'sun',
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
    </>,
    size,
  );
export const WindIcon = ({ size }: IconProps) =>
  icon('wind', <path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8" />, size);
export const BoltIcon = ({ size }: IconProps) =>
  icon('bolt', <path d="M13 2 5 13h6l-1 9 8-11h-6z" />, size);
export const SunriseIcon = ({ size }: IconProps) =>
  icon(
    'sunrise',
    <>
      <path d="M7 17a5 5 0 0 1 10 0M3 17h18M12 4v4M5.6 10.6 7 12M18.4 10.6 17 12M9 6l3-2 3 2" />
    </>,
    size,
  );
export const ThermometerIcon = ({ size }: IconProps) =>
  icon('thermometer', <path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0zM12 9v7" />, size);
export const SnowflakeIcon = ({ size }: IconProps) =>
  icon('snowflake', <path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17" />, size);
export const ExitIcon = ({ size }: IconProps) =>
  icon(
    'exit',
    <>
      <path d="M10 4H5v16h5" />
      <path d="M14 8l4 4-4 4M18 12H9" />
    </>,
    size,
  );
export const RunnerIcon = ({ size }: IconProps) =>
  icon(
    'runner',
    <>
      <circle cx="14" cy="4.5" r="1.8" />
      <path d="M8 21l3-6-2-3 3-3 3 3h3M11 15l4 2v4M9 9l-4 2" />
    </>,
    size,
  );
export const AccessibleIcon = ({ size }: IconProps) =>
  icon(
    'accessible',
    <>
      <circle cx="12" cy="4.5" r="1.8" />
      <path d="M12 8v6h4l2 5M12 11h5M8 12a5 5 0 1 0 7 6" />
    </>,
    size,
  );
export const ChatIcon = ({ size }: IconProps) =>
  icon('chat', <path d="M4 5h16v11H9l-5 4z" />, size);
export const LinkIcon = ({ size }: IconProps) =>
  icon('link', <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1" />, size);
export const DatabaseIcon = ({ size }: IconProps) =>
  icon(
    'database',
    <>
      <ellipse cx="12" cy="6" rx="8" ry="3" />
      <path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </>,
    size,
  );
export const FileTextIcon = ({ size }: IconProps) =>
  icon(
    'file-text',
    <>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4M9 12h6M9 16h6" />
    </>,
    size,
  );
export const PinIcon = ({ size }: IconProps) =>
  icon(
    'pin',
    <>
      <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>,
    size,
  );
export const DropIcon = ({ size }: IconProps) =>
  icon('drop', <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />, size);
export const HutIcon = ({ size }: IconProps) =>
  icon('hut', <path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5" />, size);
export const TentIcon = ({ size }: IconProps) =>
  icon('tent', <path d="M12 4 3 20h18zM12 4v16M9 20l3-6 3 6" />, size);
export const EyeIcon = ({ size }: IconProps) =>
  icon(
    'eye',
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>,
    size,
  );
export const WavesIcon = ({ size }: IconProps) =>
  icon('waves', <path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 14c3-3 6 3 9 0s6 3 9 0M3 20c3-3 6 3 9 0s6 3 9 0" />, size);
export const ParkingIcon = ({ size }: IconProps) =>
  icon(
    'parking',
    <>
      <rect x="4" y="3" width="16" height="18" rx="3" />
      <path d="M10 17V8h3a2.5 2.5 0 0 1 0 5h-3" />
    </>,
    size,
  );
export const BusIcon = ({ size }: IconProps) =>
  icon(
    'bus',
    <>
      <rect x="4" y="4" width="16" height="13" rx="2" />
      <path d="M4 11h16M7 20v-3M17 20v-3M8 14h.01M16 14h.01" />
    </>,
    size,
  );
export const DotIcon = ({ size }: IconProps) =>
  icon('dot', <circle cx="12" cy="12" r="3" />, size);
