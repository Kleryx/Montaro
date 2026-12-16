// Generated from packages/ui/src/components/icons.tsx (the web's icons), for react-native-svg:
// same 24 px grid, 2 px stroke, round ends. `color` sets the stroke (currentColor).
import type { ReactNode } from 'react';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';

export type IconProps = { size?: number; color?: string };

const base = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export function InfoIcon({ color }: IconProps = {}) {
  return (
    <Svg {...base} color={color}>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M12 11v5M12 8h.01" />
    </Svg>
  );
}

export function WarningIcon({ color }: IconProps = {}) {
  return (
    <Svg {...base} color={color}>
      <Path d="M12 3 2 20h20z" />
      <Path d="M12 10v4M12 17h.01" />
    </Svg>
  );
}

export function CriticalIcon({ color }: IconProps = {}) {
  return (
    <Svg {...base} color={color}>
      <Path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z" />
      <Path d="m9 9 6 6M15 9l-6 6" />
    </Svg>
  );
}

export function SearchIcon({ color }: IconProps = {}) {
  return (
    <Svg {...base} width={18} height={18} color={color}>
      <Circle cx="11" cy="11" r="7" />
      <Path d="m20 20-4-4" />
    </Svg>
  );
}

/* Action and statistic icons (design-local): one stroke style, 20 px, next to a text label. */

function icon(_name: string, children: ReactNode, size = 20, color?: string) {
  return (
    <Svg {...base} width={size} height={size} color={color}>
      {children}
    </Svg>
  );
}

export const RouteIcon = ({ size, color }: IconProps) =>
  icon(
    'route',
    <>
      <Circle cx="6" cy="19" r="2.5" />
      <Circle cx="18" cy="5" r="2.5" />
      <Path d="M8.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.5" />
    </>,
    size,
    color,
  );
export const DownloadIcon = ({ size, color }: IconProps) =>
  icon(
    'download',
    <>
      <Path d="M12 4v11M7 10l5 5 5-5" />
      <Path d="M5 20h14" />
    </>,
    size,
    color,
  );
export const CubeIcon = ({ size, color }: IconProps) =>
  icon(
    'cube',
    <>
      <Path d="M12 3 4 7.5v9L12 21l8-4.5v-9z" />
      <Path d="M4 7.5 12 12l8-4.5M12 12v9" />
    </>,
    size,
    color,
  );
export const PrinterIcon = ({ size, color }: IconProps) =>
  icon(
    'printer',
    <>
      <Path d="M7 9V3h10v6" />
      <Rect x="3" y="9" width="18" height="8" rx="2" />
      <Path d="M7 14h10v7H7z" />
    </>,
    size,
    color,
  );
export const FolderPlusIcon = ({ size, color }: IconProps) =>
  icon(
    'folder-plus',
    <>
      <Path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <Path d="M12 10v6M9 13h6" />
    </>,
    size,
    color,
  );
export const WatchIcon = ({ size, color }: IconProps) =>
  icon(
    'watch',
    <>
      <Rect x="6" y="6" width="12" height="12" rx="3" />
      <Path d="M9 6l1-3h4l1 3M9 18l1 3h4l1-3M12 10v2l1.5 1.5" />
    </>,
    size,
    color,
  );
export const CardIcon = ({ size, color }: IconProps) =>
  icon(
    'card',
    <>
      <Rect x="3" y="5" width="18" height="14" rx="2" />
      <Path d="M7 10h6M7 14h10" />
    </>,
    size,
    color,
  );
export const FlagIcon = ({ size, color }: IconProps) =>
  icon(
    'flag',
    <>
      <Path d="M5 21V4" />
      <Path d="M5 4h11l-2 4 2 4H5" />
    </>,
    size,
    color,
  );
export const NoteIcon = ({ size, color }: IconProps) =>
  icon(
    'note',
    <>
      <Path d="M4 4h16v12l-4 4H4z" />
      <Path d="M16 20v-4h4M8 9h8M8 13h5" />
    </>,
    size,
    color,
  );
export const SignpostIcon = ({ size, color }: IconProps) =>
  icon(
    'signpost',
    <>
      <Path d="M12 3v18M9 21h6" />
      <Path d="M5 6h11l3 2.5L16 11H5z" />
    </>,
    size,
    color,
  );
export const ChevronDownIcon = ({ size, color }: IconProps) =>
  icon('chevron-down', <Path d="M6 9l6 6 6-6" />, size ?? 16);
export const SwapIcon = ({ size, color }: IconProps) =>
  icon(
    'swap',
    <>
      <Path d="M7 4 3 8l4 4M3 8h14" />
      <Path d="m17 20 4-4-4-4M21 16H7" />
    </>,
    size,
    color,
  );
export const RulerIcon = ({ size, color }: IconProps) =>
  icon(
    'ruler',
    <>
      <Path d="M3 16 16 3l5 5L8 21z" />
      <Path d="m7 12 2 2M10 9l2 2M13 6l2 2" />
    </>,
    size,
    color,
  );
export const TrendUpIcon = ({ size, color }: IconProps) =>
  icon(
    'trend-up',
    <>
      <Path d="M3 18 9 12l4 4 8-8" />
      <Path d="M15 8h6v6" />
    </>,
    size,
    color,
  );
export const TrendDownIcon = ({ size, color }: IconProps) =>
  icon(
    'trend-down',
    <>
      <Path d="M3 6l6 6 4-4 8 8" />
      <Path d="M15 16h6v-6" />
    </>,
    size,
    color,
  );
export const ClockIcon = ({ size, color }: IconProps) =>
  icon(
    'clock',
    <>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M12 7v5l3 2" />
    </>,
    size,
    color,
  );
export const MountainIcon = ({ size, color }: IconProps) =>
  icon(
    'mountain',
    <>
      <Path d="M2 20 9 7l4 7 2.5-4L22 20z" />
      <Path d="m7.5 10 1.5 1.5L10.5 10" />
    </>,
    size,
    color,
  );
export const HeartbeatIcon = ({ size, color }: IconProps) =>
  icon('heartbeat', <Path d="M3 12h4l2-5 4 10 2-5h6" />, size, color);

/* Section and place icons of the trail page (#977): the same stroke style, always with the text. */
export const ListIcon = ({ size, color }: IconProps) =>
  icon('list', <Path d="M4 6h16M4 12h16M4 18h10" />, size, color);
export const CloudIcon = ({ size, color }: IconProps) =>
  icon(
    'cloud',
    <Path d="M7 18a4 4 0 0 1 0-8 5 5 0 0 1 9.6-1.5A3.5 3.5 0 1 1 17 18z" />,
    size,
    color,
  );
export const ShieldIcon = ({ size, color }: IconProps) =>
  icon('shield', <Path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />, size, color);
export const CarIcon = ({ size, color }: IconProps) =>
  icon(
    'car',
    <>
      <Path d="M5 16V11l2-5h10l2 5v5zM3 16h18v3H3z" />
      <Path d="M7 13h.01M17 13h.01" />
    </>,
    size,
    color,
  );
export const CameraIcon = ({ size, color }: IconProps) =>
  icon(
    'camera',
    <>
      <Rect x="3" y="6" width="18" height="14" rx="2" />
      <Circle cx="12" cy="13" r="3.5" />
      <Path d="M8 6l1.5-2h5L16 6" />
    </>,
    size,
    color,
  );
export const StarIcon = ({ size, color }: IconProps) =>
  icon(
    'star',
    <Path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
    size,
    color,
  );
export const BackpackIcon = ({ size, color }: IconProps) =>
  icon('backpack', <Path d="M8 7V5a4 4 0 0 1 8 0v2M5 7h14l-1 14H6z" />, size, color);
export const MoreIcon = ({ size, color }: IconProps) =>
  icon(
    'more',
    <>
      <Circle cx="5" cy="12" r="1.5" />
      <Circle cx="12" cy="12" r="1.5" />
      <Circle cx="19" cy="12" r="1.5" />
    </>,
    size,
    color,
  );
export const SunIcon = ({ size, color }: IconProps) =>
  icon(
    'sun',
    <>
      <Circle cx="12" cy="12" r="4" />
      <Path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
    </>,
    size,
    color,
  );
export const SnowflakeIcon = ({ size, color }: IconProps) =>
  icon('snowflake', <Path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17" />, size, color);
export const ExitIcon = ({ size, color }: IconProps) =>
  icon(
    'exit',
    <>
      <Path d="M10 4H5v16h5" />
      <Path d="M14 8l4 4-4 4M18 12H9" />
    </>,
    size,
    color,
  );
export const RunnerIcon = ({ size, color }: IconProps) =>
  icon(
    'runner',
    <>
      <Circle cx="14" cy="4.5" r="1.8" />
      <Path d="M8 21l3-6-2-3 3-3 3 3h3M11 15l4 2v4M9 9l-4 2" />
    </>,
    size,
    color,
  );
export const AccessibleIcon = ({ size, color }: IconProps) =>
  icon(
    'accessible',
    <>
      <Circle cx="12" cy="4.5" r="1.8" />
      <Path d="M12 8v6h4l2 5M12 11h5M8 12a5 5 0 1 0 7 6" />
    </>,
    size,
    color,
  );
export const ChatIcon = ({ size, color }: IconProps) =>
  icon('chat', <Path d="M4 5h16v11H9l-5 4z" />, size, color);
export const LinkIcon = ({ size, color }: IconProps) =>
  icon(
    'link',
    <Path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1" />,
    size,
    color,
  );
export const DatabaseIcon = ({ size, color }: IconProps) =>
  icon(
    'database',
    <>
      <Ellipse cx="12" cy="6" rx="8" ry="3" />
      <Path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </>,
    size,
    color,
  );
export const FileTextIcon = ({ size, color }: IconProps) =>
  icon(
    'file-text',
    <>
      <Path d="M6 3h8l4 4v14H6z" />
      <Path d="M14 3v4h4M9 12h6M9 16h6" />
    </>,
    size,
    color,
  );
export const PinIcon = ({ size, color }: IconProps) =>
  icon(
    'pin',
    <>
      <Path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
      <Circle cx="12" cy="9.5" r="2.5" />
    </>,
    size,
    color,
  );
export const DropIcon = ({ size, color }: IconProps) =>
  icon('drop', <Path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />, size, color);
export const HutIcon = ({ size, color }: IconProps) =>
  icon('hut', <Path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5" />, size, color);
export const TentIcon = ({ size, color }: IconProps) =>
  icon('tent', <Path d="M12 4 3 20h18zM12 4v16M9 20l3-6 3 6" />, size, color);
export const EyeIcon = ({ size, color }: IconProps) =>
  icon(
    'eye',
    <>
      <Path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
      <Circle cx="12" cy="12" r="3" />
    </>,
    size,
    color,
  );
export const WavesIcon = ({ size, color }: IconProps) =>
  icon(
    'waves',
    <Path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 14c3-3 6 3 9 0s6 3 9 0M3 20c3-3 6 3 9 0s6 3 9 0" />,
    size,
    color,
  );
export const ParkingIcon = ({ size, color }: IconProps) =>
  icon(
    'parking',
    <>
      <Rect x="4" y="3" width="16" height="18" rx="3" />
      <Path d="M10 17V8h3a2.5 2.5 0 0 1 0 5h-3" />
    </>,
    size,
    color,
  );
export const BusIcon = ({ size, color }: IconProps) =>
  icon(
    'bus',
    <>
      <Rect x="4" y="4" width="16" height="13" rx="2" />
      <Path d="M4 11h16M7 20v-3M17 20v-3M8 14h.01M16 14h.01" />
    </>,
    size,
    color,
  );
export const DotIcon = ({ size, color }: IconProps) =>
  icon('dot', <Circle cx="12" cy="12" r="3" />, size, color);
